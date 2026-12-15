import 'server-only';
import { generateText } from 'ai';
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
  Platform
} from '../../features/reputation/api/types.ts';

import {
  analysisFingerprint,
  buildTargets,
  chunk,
  prompt,
  extractJson,
  modelResult,
  normalizeEvaluation,
  redactAnalysisText,
  type Target
} from './analysis-core';
export { analysisFingerprint } from './analysis-core';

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
            const normalized = normalizeEvaluation(item);
            const unconfirmed = !normalized.valid;
            const status = unconfirmed ? 'excluded' : 'analyzed';
            if (status === 'analyzed') summary.analyzed++;
            else summary.excluded++;
            records.push({
              id: `${target.kind}:${target.id}`,
              kind: target.kind,
              targetId: target.id,
              status,
              brand: item.brand,
              valid: normalized.valid,
              sentiment: normalized.sentiment,
              reason: normalized.reason,
              thirdParty: normalized.thirdParty,
              marketing: normalized.marketing,
              evidence: target.text.slice(0, 400),
              risk: normalized.valid && item.risk && item.sentiment === 'negative',
              topic: normalized.valid ? redactAnalysisText(item.topic) : null,
              fingerprint: analysisFingerprint(target),
              model: policy.model,
              updatedAt: new Date().toISOString()
            });
          }
        } catch {
          await call?.finish('error').catch(() => undefined);
          const reason = '模型请求或结构化响应失败，未生成有效结果；请检查网关、额度及配置。';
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
