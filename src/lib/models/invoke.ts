import 'server-only';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { generateText, streamText, toUIMessageStream, createUIMessageStreamResponse } from 'ai';
import { z } from 'zod';
import {
  gateway,
  gatewayURL,
  unseal,
  priceBound,
  ModelError,
  type GatewayChannel,
  type GatewayPage,
  type GatewayLog
} from './gateway.ts';
import { modelStore, type ModelPolicy } from './store.ts';
export const chatBody = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        parts: z
          .array(
            z.union([
              z.object({ type: z.literal('text'), text: z.string().max(100000) }),
              z.object({ type: z.literal('step-start') }),
              z.object({ type: z.literal('reasoning'), text: z.string().max(100000) })
            ])
          )
          .min(1)
          .max(10)
      })
    )
    .min(1)
    .max(24)
});
async function prepareInvocationUnsafe(
  employee: string,
  module: 'ai-chat' | 'connection-test' | 'reputation-analysis',
  messages: { role: 'user' | 'assistant'; content: string }[],
  signal: AbortSignal,
  expectedPolicy?: ModelPolicy
) {
  const store = modelStore();
  const policy = store.getPolicy(module);
  if (expectedPolicy && JSON.stringify(policy) !== JSON.stringify(expectedPolicy))
    throw new ModelError(409, '模型配置已更新，自动任务已暂停');
  const channel = await gateway<GatewayChannel>(`/api/channel/${policy.channelId}`);
  if (channel.status !== 1 || !channel.models.split(',').includes(policy.model))
    throw new ModelError(403, '模型或供应商已停用，请联系管理员');
  const rate = await priceBound(policy.model);
  const bound = messages.reduce((sum, m) => sum + Buffer.byteLength(m.content, 'utf8') + 128, 256);
  const reservation = store.reserve(
    module,
    employee,
    module === 'ai-chat'
      ? '工作台 AI 对话'
      : module === 'connection-test'
        ? '管理员连接测试'
        : '口碑模型分析',
    policy.model,
    bound,
    rate,
    policy
  );
  let gatewayId: string | undefined;
  let finished = false;
  const abortSignal = AbortSignal.any([signal, AbortSignal.timeout(policy.timeout * 1000)]);
  const provider = createOpenAICompatible({
    name: 'heping-new-api',
    baseURL: gatewayURL() + '/v1',
    apiKey: unseal(policy.credential) + `-${policy.channelId}`,
    includeUsage: true,
    fetch: async (input, init) => {
      const response = await fetch(input, { ...init, redirect: 'error' });
      gatewayId = response.headers.get('x-oneapi-request-id') || undefined;
      if (gatewayId)
        store.db
          .prepare('UPDATE model_audit SET gateway_id=? WHERE id=?')
          .run(gatewayId, reservation.id);
      return response;
    }
  });
  async function finish(status: string, input?: number, output?: number) {
    if (finished) return;
    finished = true;
    store.finish(reservation.id, status, input, output, gatewayId);
    if (gatewayId) {
      try {
        const logs = await gateway<GatewayPage<GatewayLog>>(
          `/api/log/?type=2&request_id=${encodeURIComponent(gatewayId)}&p=1&page_size=30`
        );
        const rows = logs.items.filter((l) => l.request_id === gatewayId && l.type === 2);
        if (rows.length)
          store.reconcile(
            reservation.id,
            rows.reduce((s, l) => s + l.quota, 0)
          );
      } catch {
        /* Uncertain consumption retains full reservation. */
      }
    }
  }
  return {
    options: {
      model: provider.chatModel(policy.model),
      messages,
      maxOutputTokens: policy.maxOutput,
      maxRetries: 0,
      ...(channel.type === 43
        ? { providerOptions: { hepingNewApi: { thinking: { type: 'disabled' } } } }
        : {}),
      abortSignal
    },
    finish,
    id: reservation.id
  };
}
export async function prepareInvocation(
  employee: string,
  module: 'ai-chat' | 'connection-test' | 'reputation-analysis',
  messages: { role: 'user' | 'assistant'; content: string }[],
  signal: AbortSignal,
  expectedPolicy?: ModelPolicy
) {
  try {
    return await prepareInvocationUnsafe(employee, module, messages, signal, expectedPolicy);
  } catch (error) {
    if (error instanceof ModelError) modelStore().reject(module, employee);
    throw error;
  }
}
export async function streamChat(employee: string, body: unknown, signal: AbortSignal) {
  const parsed = chatBody.parse(body);
  if (parsed.messages.at(-1)?.role !== 'user')
    throw new ModelError(400, '最后一条消息必须为员工输入');
  const messages = parsed.messages.map((m) => ({
    role: m.role,
    content: m.parts
      .filter((p) => p.type === 'text')
      .map((p) => p.text)
      .join('\n')
  }));
  const call = await prepareInvocation(employee, 'ai-chat', messages, signal);
  try {
    const result = streamText({
      ...call.options,
      onEnd: async ({ usage }) => {
        await call.finish('success', usage.inputTokens, usage.outputTokens);
      },
      onError: async () => {
        await call.finish('error');
      },
      onAbort: async () => {
        await call.finish('aborted');
      }
    });
    return createUIMessageStreamResponse({
      stream: toUIMessageStream({
        stream: result.stream,
        onError: () => '模型调用失败或超时，请检查额度及连接；不会自动重试。'
      })
    });
  } catch (error) {
    await call.finish('error');
    throw error;
  }
}
export async function testConnection(employee: string, signal: AbortSignal) {
  const call = await prepareInvocation(
    employee,
    'connection-test',
    [{ role: 'user', content: '只回复：连接成功' }],
    signal
  );
  try {
    const result = await generateText(call.options);
    await call.finish('success', result.usage.inputTokens, result.usage.outputTokens);
    return {
      success: true,
      id: call.id,
      text: result.text,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens
    };
  } catch {
    await call.finish('error');
    throw new ModelError(502, '连接测试失败：请检查供应商密钥、余额、模型名称及网络。');
  }
}
