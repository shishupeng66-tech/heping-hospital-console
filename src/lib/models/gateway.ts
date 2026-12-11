import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
export class ModelError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export interface GatewayChannel {
  id: number;
  name: string;
  type: number;
  status: number;
  models: string;
  base_url: string;
}
export interface GatewayToken {
  id: number;
  name: string;
  remain_quota: number;
  used_quota: number;
  status: number;
}
export interface GatewayLog {
  id: number;
  request_id: string;
  created_at: number;
  type: number;
  model_name: string;
  token_name: string;
  prompt_tokens: number;
  completion_tokens: number;
  quota: number;
}
export interface GatewayPage<T> {
  items: T[];
  total: number;
}
export interface GatewayOptions {
  key: string;
  value: string;
}
export function secrets() {
  try {
    return JSON.parse(
      readFileSync(
        /* turbopackIgnore: true */ resolve(
          /* turbopackIgnore: true */ process.env.MODELS_SECRET_PATH || 'data/gateway-secrets.json'
        ),
        'utf8'
      )
    ) as { username: string; password: string; encryptionKey: string };
  } catch {
    throw new ModelError(503, '模型网关尚未初始化，请先运行 bun run models:setup');
  }
}
export function seal(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(secrets().encryptionKey, 'hex'), iv);
  return Buffer.concat([
    iv,
    cipher.update(value, 'utf8'),
    cipher.final(),
    cipher.getAuthTag()
  ]).toString('base64');
}
export function unseal(value: string) {
  const bytes = Buffer.from(value, 'base64');
  const cipher = createDecipheriv(
    'aes-256-gcm',
    Buffer.from(secrets().encryptionKey, 'hex'),
    bytes.subarray(0, 12)
  );
  cipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString('utf8');
}
export const gatewayURL = () => process.env.MODELS_GATEWAY_URL || 'http://127.0.0.1:3011';
let session: { token: string; id: number; expires: number } | undefined;
let pending: Promise<void> | undefined;
async function authenticate() {
  const credential = secrets();
  let response: Response;
  try {
    response = await fetch(gatewayURL() + '/api/user/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: credential.username, password: credential.password }),
      signal: AbortSignal.timeout(10000),
      redirect: 'error'
    });
  } catch {
    throw new ModelError(503, '模型网关无法连接');
  }
  const result = await response.json();
  const data = result.data;
  if (!response.ok || !result.success || !data?.access_token || !data?.user?.id)
    throw new ModelError(503, '模型网关认证失败，请检查初始化配置');
  session = {
    token: data.access_token,
    id: data.user.id,
    expires: Math.min(Date.now() + 300000, Number(data.access_expires_at) * 1000 - 30000)
  };
}
export async function gateway<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (!session || session.expires <= Date.now()) {
    pending ??= authenticate().finally(() => {
      pending = undefined;
    });
    await pending;
  }
  let response: Response;
  try {
    response = await fetch(gatewayURL() + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session!.token}`,
        'New-Api-User': String(session!.id)
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
      cache: 'no-store'
    });
  } catch {
    throw new ModelError(503, '模型网关请求超时或不可用');
  }
  if (response.status === 401) session = undefined;
  const result = await response.json();
  if (!response.ok || !result.success)
    throw new ModelError(502, '网关操作失败，请检查配置、余额或权限');
  return result.data as T;
}
export function publicChannel(c: GatewayChannel): GatewayChannel {
  return {
    id: c.id,
    name: c.name,
    type: c.type,
    status: c.status,
    models: c.models,
    base_url: c.base_url
  };
}
export async function priceBound(model: string) {
  const options = await gateway<GatewayOptions[]>('/api/option/');
  const map = Object.fromEntries(options.map((o) => [o.key, o.value]));
  if (Number(map.QuotaPerUnit) !== 500000)
    throw new ModelError(409, '网关计费单位不兼容，已阻止调用');
  if (JSON.parse(map.ModelPrice || '{}')[model] !== undefined)
    throw new ModelError(409, '第一阶段仅支持按 Token 计费的模型');
  const ratio = JSON.parse(map.ModelRatio || '{}')[model];
  const completion =
    JSON.parse(map.CompletionRatioMeta || '{}')[model]?.ratio ??
    JSON.parse(map.CompletionRatio || '{}')[model];
  if (
    !['ratio', undefined].includes(JSON.parse(map['billing_setting.billing_mode'] || '{}')[model])
  )
    throw new ModelError(409, '第一阶段不支持表达式计费模型');
  const cache = JSON.parse(map.CacheRatio || '{}')[model] ?? 1;
  const createCache = JSON.parse(map.CreateCacheRatio || '{}')[model] ?? 1;
  const group = JSON.parse(map.GroupRatio || '{}').default;
  if (
    ![ratio, completion, cache, createCache, group].every(
      (v) => typeof v === 'number' && Number.isFinite(v) && v > 0
    )
  )
    throw new ModelError(409, '此模型尚未配置完整计费倍率，暂不能调用');
  return Math.max(ratio, ratio * completion, ratio * cache, ratio * createCache) * group;
}
