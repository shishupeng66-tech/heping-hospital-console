import {
  connectTencent,
  readActivitySnapshot,
  ActivitySyncError,
  type ReadClient
} from './tencent.ts';
import { parseActivities } from './parser.ts';
import { activityStore, openActivityStore } from './store.ts';
export async function syncActivities(
  trigger: 'manual' | 'automatic' | 'cli',
  options: {
    store?: ReturnType<typeof openActivityStore>;
    connect?: () => Promise<ReadClient>;
    now?: () => number;
  } = {}
) {
  const store = options.store ?? activityStore();
  const now = options.now ?? Date.now;
  const job = store.begin(trigger, now());
  if (job.kind !== 'started') return { status: job.kind };
  let client: ReadClient | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const work = async () => {
      client = await (options.connect ?? connectTencent)();
      const raw = await readActivitySnapshot(client, new Date(now()));
      const parsed = parseActivities(raw, { revenueTargetUnit: 'wan-yuan' });
      return { raw, parsed };
    };
    const { raw, parsed } = await Promise.race([
      work(),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new ActivitySyncError('timeout', '同步读取超时，已保留上一次成功数据')),
          180000
        );
      })
    ]);
    const result = store.publish(job, raw, parsed, now());
    return { status: 'success' as const, ...result, activityCount: parsed.activities.length };
  } catch (error) {
    const message =
      error instanceof ActivitySyncError
        ? error.message
        : error instanceof Error &&
            /缺少|未解析|区域|越界|不完整|不兼容|工作表|合并单元格/.test(error.message)
          ? error.message
          : '同步校验失败，保留上一次成功数据';
    store.fail(job, message, now());
    return { status: 'error' as const, error: message };
  } finally {
    if (timeout) clearTimeout(timeout);
    await client?.close().catch(() => undefined);
  }
}
