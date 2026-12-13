import 'server-only';
import { z } from 'zod';
import { localAuth } from '@/lib/auth';
import { getAdministrator } from '@/lib/auth/access';
import {
  gateway,
  publicChannel,
  seal,
  ModelError,
  priceBound,
  type GatewayChannel,
  type GatewayPage,
  type GatewayToken,
  type GatewayLog,
  type GatewayOptions
} from '@/lib/models/gateway';
import { modelStore, type ModelPolicy } from '@/lib/models/store';
import type { ModelOverview } from './types';
const modelName = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,99}$/);
const providerSchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(1).max(60),
  type: z.union([z.literal(43), z.literal(1)]),
  base_url: z.url().max(300),
  key: z.string().trim().min(10).max(500).optional(),
  models: z.array(modelName).min(1).max(100)
});
const policySchema = z.object({
  module: z.enum(['ai-chat', 'connection-test', 'reputation-analysis']),
  label: z.string().trim().min(1).max(60),
  channelId: z.number().int().positive(),
  model: modelName,
  enabled: z.boolean(),
  budget: z.number().int().min(0).max(500000000),
  maxInput: z.number().int().min(256).max(32000),
  maxOutput: z.number().int().min(16).max(8192),
  concurrency: z.number().int().min(1).max(4),
  timeout: z.number().int().min(5).max(90),
  rpm: z.number().int().min(1).max(30)
});
export async function modelOverview(headers: Headers, page = 1): Promise<ModelOverview> {
  await getAdministrator(localAuth, headers);
  const store = modelStore();
  const logs = store.logs(page);
  const total = (store.db.prepare('SELECT COUNT(*) AS n FROM model_audit').get() as { n: number })
    .n;
  const billing = store.db
    .prepare(
      'SELECT COALESCE(SUM(charged),0) AS quota,COALESCE(SUM(input_tokens+output_tokens),0) AS tokens,COUNT(*) AS requests FROM model_audit'
    )
    .get() as ModelOverview['billing'];
  const defaultModel =
    (
      store.db.prepare("SELECT value FROM model_settings WHERE key='defaultModel'").get() as
        | { value: string }
        | undefined
    )?.value || '';
  try {
    const channels = await gateway<GatewayPage<GatewayChannel>>('/api/channel/?p=1&page_size=100');
    const policies = await Promise.all(
      store.policies().map(async (p) => {
        const token = await gateway<GatewayToken>(`/api/token/${p.tokenId}`);
        return {
          module: p.module,
          label: p.label,
          channelId: p.channelId,
          model: p.model,
          enabled: p.enabled,
          budget: p.budget,
          maxInput: p.maxInput,
          maxOutput: p.maxOutput,
          concurrency: p.concurrency,
          timeout: p.timeout,
          rpm: p.rpm,
          spent: store.spent(p.module),
          gatewayRemaining: token.remain_quota
        };
      })
    );
    const options = await gateway<GatewayOptions[]>('/api/option/');
    const values = Object.fromEntries(options.map((o) => [o.key, o.value]));
    const ratios = JSON.parse(values.ModelRatio || '{}');
    const outputs = JSON.parse(values.CompletionRatioMeta || '{}');
    const caches = JSON.parse(values.CacheRatio || '{}');
    const prices = Object.fromEntries(
      Object.entries(ratios)
        .filter(([, r]) => typeof r === 'number')
        .map(([name, r]) => [
          name,
          {
            input: Number(r) * 2,
            output: Number(r) * 2 * (outputs[name]?.ratio ?? 1),
            cache: Number(r) * 2 * (caches[name] ?? 1)
          }
        ])
    );
    return {
      ready: true,
      prices,
      channels: channels.items.map(publicChannel),
      policies,
      logs,
      total,
      defaultModel,
      billing
    };
  } catch (error) {
    return {
      ready: false,
      prices: {},
      error: error instanceof ModelError ? error.message : '网关暂不可用',
      channels: [],
      policies: [],
      logs,
      total,
      defaultModel,
      billing
    };
  }
}
async function withLock<T>(fn: () => Promise<T>) {
  const store = modelStore();
  store.acquireAdmin();
  try {
    return await fn();
  } finally {
    store.releaseAdmin();
  }
}
export async function manageModels(headers: Headers, raw: unknown) {
  await getAdministrator(localAuth, headers);
  const action = z
    .object({
      action: z.enum([
        'provider',
        'status',
        'policy',
        'default',
        'discover',
        'reconcile',
        'pricing'
      ]),
      value: z.unknown()
    })
    .parse(raw);
  if (action.action === 'discover') {
    const id = z.number().int().positive().parse(action.value);
    const models = await gateway<string[]>(`/api/channel/fetch_models/${id}`);
    return { models: models.filter((m) => modelName.safeParse(m).success).slice(0, 100) };
  }
  if (action.action === 'reconcile') {
    await reconcileLogs();
    return { success: true };
  }
  return withLock(async () => {
    const store = modelStore();
    if (action.action === 'pricing') {
      const p = z
        .object({
          model: modelName,
          input: z.number().positive().max(1000),
          output: z.number().positive().max(1000),
          cache: z.number().positive().max(1000)
        })
        .parse(action.value);
      if (p.cache > p.input) throw new ModelError(400, '缓存命中单价不得高于输入单价');
      const options = await gateway<GatewayOptions[]>('/api/option/');
      const values = Object.fromEntries(options.map((o) => [o.key, o.value]));
      const locked = JSON.parse(values.CompletionRatioMeta || '{}')[p.model];
      if (locked?.locked && Math.abs(locked.ratio - p.output / p.input) > 0.000001)
        throw new ModelError(409, '此模型的输出倍率由网关锁定，请采用网关支持的倍率');
      for (const [key, value] of Object.entries({
        ModelRatio: p.input / 2,
        CompletionRatio: p.output / p.input,
        CacheRatio: p.cache / p.input,
        CreateCacheRatio: 1,
        'billing_setting.billing_mode': 'ratio'
      })) {
        const map = JSON.parse(values[key] || '{}');
        map[p.model] = value;
        await gateway('/api/option/', 'PUT', { key, value: JSON.stringify(map) });
      }
      const perRequest = JSON.parse(values.ModelPrice || '{}');
      if (p.model in perRequest) {
        delete perRequest[p.model];
        await gateway('/api/option/', 'PUT', {
          key: 'ModelPrice',
          value: JSON.stringify(perRequest)
        });
      }
    } else if (action.action === 'provider') {
      const p = providerSchema.parse(action.value);
      const url = new URL(p.base_url);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.port
      )
        throw new ModelError(400, '供应商地址必须为不含账号、端口或查询参数的 HTTPS 地址');
      // Administrator-controlled HTTPS destinations; New API additionally applies its SSRF guards.
      if (
        /(^|\.)(localhost|local|internal)$/.test(url.hostname) ||
        /^\d+[.:]/.test(url.hostname) ||
        url.hostname.includes(':')
      )
        throw new ModelError(400, '不允许本地或内网供应商地址');
      const channel = {
        name: p.name,
        type: p.type,
        base_url: p.base_url.replace(/\/$/, ''),
        models: p.models.join(','),
        group: 'default',
        ...(p.key ? { key: p.key } : {})
      };
      if (p.id) await gateway('/api/channel/', 'PUT', { ...channel, id: p.id });
      else {
        if (!p.key) throw new ModelError(400, '新建供应商必须输入 API Key');
        await gateway('/api/channel/', 'POST', {
          mode: 'single',
          channel: { ...channel, status: 1 }
        });
      }
    } else if (action.action === 'status') {
      const s = z
        .object({ id: z.number().int().positive(), enabled: z.boolean() })
        .parse(action.value);
      await gateway(`/api/channel/${s.id}/status`, 'POST', { status: s.enabled ? 1 : 2 });
    } else if (action.action === 'default') {
      const model = modelName.parse(action.value);
      await priceBound(model);
      store.db
        .prepare(
          "INSERT INTO model_settings VALUES('defaultModel',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value"
        )
        .run(model);
    } else if (action.action === 'policy') {
      const p = policySchema.parse(action.value);
      const c = await gateway<GatewayChannel>(`/api/channel/${p.channelId}`);
      if (!c.models.split(',').includes(p.model))
        throw new ModelError(400, '所选供应商未配置该模型');
      await priceBound(p.model);
      let previous: ModelPolicy | undefined;
      try {
        previous = store.getPolicy(p.module);
      } catch {
        /* New module. */
      }
      const remain = Math.max(0, p.budget - store.spent(p.module));
      const tokenPayload = {
        name: `heping-${p.module}`,
        expired_time: -1,
        remain_quota: remain,
        unlimited_quota: false,
        model_limits_enabled: true,
        model_limits: p.model,
        group: 'default',
        allow_ips: '',
        cross_group_retry: false
      };
      let tokenId = previous?.tokenId;
      let credential = previous?.credential;
      if (tokenId) await gateway('/api/token/', 'PUT', { ...tokenPayload, id: tokenId });
      else {
        await gateway('/api/token/', 'POST', tokenPayload);
        const result = await gateway<GatewayPage<GatewayToken>>(
          `/api/token/search?keyword=${encodeURIComponent(tokenPayload.name)}&p=1&page_size=100`
        );
        const token = result.items
          .filter((t) => t.name === tokenPayload.name)
          .toSorted((a, b) => b.id - a.id)[0];
        if (!token) throw new ModelError(502, '网关令牌创建后未找到');
        tokenId = token.id;
        const key = await gateway<{ key: string }>(`/api/token/${tokenId}/key`, 'POST');
        credential = seal(key.key);
      }
      await gateway('/api/token/?status_only=true', 'PUT', {
        id: tokenId,
        status: p.enabled && remain > 0 ? 1 : 2
      });
      store.save({ ...p, tokenId, credential: credential! });
    }
    return { success: true };
  });
}
export async function reconcileLogs() {
  const store = modelStore();
  const rows = store.db
    .prepare(
      "SELECT id,gateway_id FROM model_audit WHERE gateway_id IS NOT NULL AND status != 'running' AND settled=0 ORDER BY started DESC LIMIT 200"
    )
    .all() as { id: string; gateway_id: string }[];
  for (const row of rows) {
    const page = await gateway<GatewayPage<GatewayLog>>(
      `/api/log/?type=2&request_id=${encodeURIComponent(row.gateway_id)}&p=1&page_size=30`
    );
    const records = page.items.filter((l) => l.request_id === row.gateway_id && l.type === 2);
    if (records.length)
      store.reconcile(
        row.id,
        records.reduce((sum, l) => sum + l.quota, 0)
      );
  }
}
