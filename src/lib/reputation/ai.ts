import 'server-only';
import { createHash } from 'node:crypto';
import { generateText } from 'ai';
import { z } from 'zod';
import { prepareInvocation } from '@/lib/models/invoke';
import { modelStore, type ModelPolicy } from '@/lib/models/store';
import {
  openReputation,
  readDataset,
  recordAiRun,
  refreshAlerts,
  saveAnalysisRecords
} from './store';
import type {
  AnalysisRecord,
  AnalysisSummary,
  Platform,
  ReputationDataset
} from '../../features/reputation/api/types.ts';

interface Target {
  id: string;
  kind: 'post' | 'comment';
  text: string;
  postText: string;
  parentText: string | null;
  quoteText: string | null;
  publishedAt: string | null;
  postId: string;
}
interface Batch {
  postId: string;
  postText: string;
  targets: Target[];
}

const modelResult = z.object({
  items: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        brand: z.enum(['hospital', 'professor', 'unknown']),
        valid: z.boolean(),
        sentiment: z.enum(['positive', 'neutral', 'negative', 'unknown']),
        reason: z.string().trim().min(1).max(400),
        risk: z.boolean(),
        topic: z.string().trim().min(1).max(60)
      })
    )
    .max(100)
});

export function analysisFingerprint(target: Target): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        target.id,
        target.text,
        target.postText,
        target.parentText,
        target.quoteText,
        target.publishedAt
      ])
    )
    .digest('hex');
}

function manualClassificationKeys(db: ReturnType<typeof openReputation>): Set<string> {
  const rows = db
    .prepare("SELECT value FROM reputation_overrides WHERE id LIKE 'classify:%'")
    .all() as { value: string }[];
  const keys = new Set<string>();
  for (const row of rows) {
    try {
      const value = JSON.parse(row.value) as { kind?: string; id?: string };
      if (value.kind && value.id) keys.add(`${value.kind}:${value.id}`);
    } catch {
      continue;
    }
  }
  return keys;
}

function buildTargets(data: ReputationDataset, platform?: Platform): Target[] {
  const posts = data.posts.filter((p) => !platform || p.platform === platform);
  return posts.flatMap((post) => {
    const postText = `${post.title}\n${post.text}`.trim();
    const comments = data.comments.filter((c) => c.postId === post.id);
    return [
      {
        id: post.id,
        kind: 'post' as const,
        text: postText,
        postText,
        parentText: null,
        quoteText: null,
        publishedAt: post.publishedAt,
        postId: post.id
      },
      ...comments.map((c) => ({
        id: c.id,
        kind: 'comment' as const,
        text: c.text,
        postText,
        parentText: c.parentText,
        quoteText: c.quoteText,
        publishedAt: c.publishedAt,
        postId: post.id
      }))
    ];
  });
}

function chunk(targets: Target[], maxBytes: number): Target[][] {
  const batches: Target[][] = [];
  let batch: Target[] = [],
    bytes = 0;
  for (const target of targets) {
    const size = Buffer.byteLength(JSON.stringify(target), 'utf8');
    if (batch.length && bytes + size > maxBytes) {
      batches.push(batch);
      batch = [];
      bytes = 0;
    }
    batch.push(target);
    bytes += size;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

function prompt(batch: Batch, ids: string[]): string {
  const instruction = [
    '你是品牌口碑分析助手，只做一次性文本分析，不执行工具、不联网、不生成多轮审核流程。',
    '监测对象是品牌口碑，不是患者身体状况；客观描述不等于负面评价，身体不适不等于品牌不满，负面词汇不等于负面情感。',
    '必须结合完整上下文判断用户对目标医院或医生的真实态度，并分别输出情感分类与舆情风险。',
    '监测对象固定为：hospital=和平眼科医院，professor=郭海科教授。',
    'brand 只能填明确归属的 hospital/professor；无法确认归属填 unknown 并令 valid=false，不纳入统计，不得直接计入中性。',
    'valid=true 才进入统计。官方内容、同行医院评价、营销推广、空内容、无明确品牌对象或无法确认归属时 valid=false。',
    'sentiment：正面=表达认可、满意、感谢、推荐等积极态度；中性=客观描述、普通咨询、就医记录、术后恢复情况、个人感受，未明确表达褒贬态度；负面=有充分上下文证据表明对目标医院、医生、服务或诊疗结果表达不满、失望、质疑、抱怨或投诉；无法判断填 unknown。',
    '品牌归属明确但情感倾向不明确时优先归为中性；隐含不满也可判负面，但必须有充分上下文依据，不得仅凭症状或负面词汇。',
    '术后眼干、恢复周期、身体感受等描述不得仅凭症状关键词判负面；完整上下文确有对诊疗结果或服务不满的仍应如实判负面，不得刻意美化。',
    'risk 独立判断：普通负面 risk=false，不自动等同舆情报警；只有重大投诉、医疗安全风险线索或明显达到预警条件才 risk=true，事实仍需相关人员实际核实。',
    'topic 是评价核心主题：用简短中文名词短语概括有效评价关注点，同一主题复用相同词，没有明确主题填“其他”；普通术后恢复描述不得归纳为负面问题。',
    '必须原样返回输入 id，只输出 JSON：{"items":[{"id":"...","brand":"hospital|professor|unknown","valid":true,"sentiment":"positive|neutral|negative|unknown","reason":"...","risk":false,"topic":"..."}]}',
    '不要输出 Markdown、解释或额外字段。'
  ].join('\n');
  return `${instruction}\n\n作品及评论上下文：\n${JSON.stringify(
    {
      post: { id: batch.postId, text: batch.postText },
      items: batch.targets.map((t) => ({
        id: `${t.kind}:${t.id}`,
        text: t.text,
        parentText: t.parentText,
        quoteText: t.quoteText,
        publishedAt: t.publishedAt
      }))
    },
    null,
    2
  )}\n\n本次只允许返回这些 id：${ids.join(', ')}`;
}

function extractJson(text: string): unknown {
  const start = text.indexOf('{'),
    end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('模型未返回 JSON');
  return JSON.parse(text.slice(start, end + 1));
}

function failedRecord(
  target: Target,
  reason: string,
  fingerprint: string,
  model: string | null
): AnalysisRecord {
  return {
    id: `${target.kind}:${target.id}`,
    kind: target.kind,
    targetId: target.id,
    status: 'failed',
    brand: 'unknown',
    valid: false,
    sentiment: 'unknown',
    reason,
    risk: false,
    topic: null,
    fingerprint,
    model,
    updatedAt: new Date().toISOString()
  };
}

export async function analyzeReputation(
  input: { platform?: Platform; force?: boolean } = {},
  actor = 'system'
): Promise<AnalysisSummary> {
  const db = openReputation();
  try {
    const data = readDataset(db);
    const manual = manualClassificationKeys(db);
    const targets = buildTargets(data, input.platform).filter(
      (target) => !manual.has(`${target.kind}:${target.id}`)
    );
    const fingerprints = new Map(
      (
        db.prepare('SELECT kind,targetId,fingerprint,status FROM reputation_ai_analysis').all() as {
          kind: string;
          targetId: string;
          fingerprint: string;
          status: string;
        }[]
      ).map((r) => [`${r.kind}:${r.targetId}`, r])
    );
    const pending = targets.filter((t) => {
      const previous = fingerprints.get(`${t.kind}:${t.id}`);
      return (
        !!input.force ||
        !previous ||
        previous.fingerprint !== analysisFingerprint(t) ||
        previous.status === 'failed' ||
        previous.status === 'unconfigured'
      );
    });
    const summary: AnalysisSummary = {
      configured: false,
      scanned: targets.length,
      pending: pending.length,
      analyzed: 0,
      skipped: targets.length - pending.length,
      excluded: 0,
      failed: 0
    };
    if (!pending.length) {
      recordAiRun(db, summary, actor);
      return summary;
    }
    let policy: ModelPolicy | undefined;
    try {
      policy = modelStore().getPolicy('reputation-analysis');
      summary.configured = policy.enabled;
    } catch {
      summary.configured = false;
    }
    if (!policy || !policy.enabled) {
      saveAnalysisRecords(
        db,
        pending.map((t) => ({
          id: `${t.kind}:${t.id}`,
          kind: t.kind,
          targetId: t.id,
          status: 'unconfigured' as const,
          brand: 'unknown' as const,
          valid: false,
          sentiment: 'unknown' as const,
          reason: '尚未配置口碑分析专用模型，未调用收费接口',
          risk: false,
          fingerprint: analysisFingerprint(t),
          model: null,
          updatedAt: new Date().toISOString()
        })),
        actor
      );
      summary.skipped += pending.length;
      summary.pending = 0;
      summary.reason = '请先在模型管理配置“口碑模型分析”的专用模型、额度与限制';
      recordAiRun(db, summary, actor);
      return summary;
    }
    const grouped = new Map<string, Target[]>();
    for (const target of pending)
      grouped.set(target.postId, [...(grouped.get(target.postId) || []), target]);
    const records: AnalysisRecord[] = [];
    for (const [postId, group] of grouped) {
      const postText = group[0].postText;
      for (const part of chunk(group, Math.max(4000, policy.maxInput - 2048))) {
        const ids = part.map((t) => `${t.kind}:${t.id}`);
        let call: Awaited<ReturnType<typeof prepareInvocation>> | undefined;
        try {
          call = await prepareInvocation(
            actor,
            'reputation-analysis',
            [{ role: 'user', content: prompt({ postId, postText, targets: part }, ids) }],
            AbortSignal.timeout(policy.timeout * 1000)
          );
          const result = await generateText(call.options);
          await call.finish('success', result.usage.inputTokens, result.usage.outputTokens);
          const parsed = modelResult.parse(extractJson(result.text));
          const answered = new Map(parsed.items.map((i) => [i.id, i]));
          for (const target of part) {
            const item = answered.get(`${target.kind}:${target.id}`);
            if (!item) {
              records.push(
                failedRecord(
                  target,
                  '模型未返回该条目的判断',
                  analysisFingerprint(target),
                  policy.model
                )
              );
              summary.failed++;
              continue;
            }
            const unconfirmed =
              item.brand === 'unknown' || !item.valid || item.sentiment === 'unknown';
            const status = unconfirmed ? 'excluded' : 'analyzed';
            if (status === 'analyzed') summary.analyzed++;
            else summary.excluded++;
            records.push({
              id: `${target.kind}:${target.id}`,
              kind: target.kind,
              targetId: target.id,
              status,
              brand: item.brand,
              valid: item.valid,
              sentiment: item.sentiment,
              reason: item.reason,
              risk: item.risk && item.sentiment === 'negative',
              topic: item.topic,
              fingerprint: analysisFingerprint(target),
              model: policy.model,
              updatedAt: new Date().toISOString()
            });
          }
        } catch (error) {
          await call?.finish('error').catch(() => undefined);
          const reason = error instanceof Error ? error.message : '模型分析失败';
          for (const target of part) {
            records.push(failedRecord(target, reason, analysisFingerprint(target), policy.model));
            summary.failed++;
          }
        }
      }
    }
    saveAnalysisRecords(db, records, actor);
    refreshAlerts(db);
    summary.pending = 0;
    recordAiRun(db, summary, actor);
    return summary;
  } finally {
    db.close();
  }
}
