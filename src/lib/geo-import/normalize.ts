import { resolveAIModel } from '../ai-models/registry.ts';
import { createHash } from 'node:crypto';
import { entities, targets, type TargetId } from '../brand-influence/config.ts';
import { cleanAnswer, parseSample, detect, sourceKind } from '../brand-influence/parse.ts';
import type { Sample, Reference } from '../../features/brand-influence/api/types.ts';
import type { GeoImportRecord } from './contract.ts';
export function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object')
    return `{${Object.entries(value)
      .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(',')}}`;
  return JSON.stringify(value);
}
export function platformId(r: GeoImportRecord): string {
  return `tabbit-${sha256(canonical(r.model)).slice(0, 24)}`;
}
export function recordKey(r: GeoImportRecord): string {
  return sha256(canonical([r.channel, r.taskId, r.model.provider, r.model.id]));
}
export function contentKey(r: GeoImportRecord): string {
  return sha256(canonical([r.channel, r.monitorDate, r.model, r.question, r.raw.sha256]));
}
export function recordHash(r: GeoImportRecord): string {
  // Location is a transport property, not part of the immutable business record.
  return sha256(canonical({ ...r, raw: { sha256: r.raw.sha256 } }));
}
function source(r: GeoImportRecord['sources']['inlineCitations'][number], id: string): Reference {
  const url = r.url;
  const kind = sourceKind(url, r.title ?? '未返回标题');
  return {
    id,
    rank: r.index,
    title: r.title ?? '未返回标题',
    url,
    domain: url ? new URL(url).hostname.replace(/^www\./, '') : '未返回',
    snippet: r.snippet,
    published: null,
    cited: r.cited,
    kind
  };
}
export function normalizeRecord(r: GeoImportRecord): Sample[] {
  const result: Sample[] = [];
  for (const target of r.question.targets) {
    // Reuse the existing cleaning, four-dimension detector and reviewed entity dictionary.
    // The legacy parser's two fixed questions are internal adapters only, never saved as the real question.
    const s = parseSample(
      {
        data: {
          ent: {
            raw_result: {
              platform: 'deepseek',
              query: targets.find((t) => t.id === target)!.question,
              monitorDate: r.monitorDate,
              success: r.collection.status === 'complete',
              rawContent: r.answerMarkdown,
              references: [],
              agentSteps: []
            }
          }
        }
      },
      'hermes-import'
    );
    s.id = `geo-${recordKey(r)}-${target}`;
    s.platform = platformId(r);
    s.query = r.question.text;
    s.valid =
      r.collection.status === 'complete' &&
      r.analysis.status === 'complete' &&
      r.analysis.targets[target].mentioned !== null &&
      cleanAnswer(r.answerMarkdown).text.length > 0;
    s.status = !s.valid
      ? `采集${r.collection.status} / 分析${r.analysis.status} / 归属${r.analysis.targets[target].mentioned === null ? '未知' : '已确认'}`
      : ['direct_evaluation', 'other'].includes(r.question.category)
        ? '非自然推荐样本（不计核心指标）'
        : '采集及分析完成';
    s.shareLink = r.collection.conversationUrl;
    s.credits = null;
    s.elapsedMs =
      r.collection.durationSeconds === null ? null : r.collection.durationSeconds * 1000;
    s.sources = [
      ...r.sources.inlineCitations.map((v) => source(v, `${s.id}-inline-${v.index}`)),
      ...r.sources.searchReferences.map((v) => source(v, `${s.id}-search-${v.index}`))
    ];
    s.rounds = r.sources.searchReferences.length
      ? [
          {
            name: 'Tabbit搜索参考资料',
            queries: [],
            queryOrigin: '本次接口未提供实际搜索词，不从标题推断',
            results: r.sources.searchReferences.map((v) => ({
              title: v.title ?? '',
              url: v.url,
              snippet: v.snippet
            }))
          }
        ]
      : [];
    const detectedAnswerOccurrences: Record<TargetId, number> = { hospital: 0, professor: 0 };
    for (const t of targets) {
      const a = r.analysis.targets[t.id];
      const old = s.analyses[t.id];
      detectedAnswerOccurrences[t.id] = detect(cleanAnswer(r.answerMarkdown).text, t).count;
      s.analyses[t.id] = {
        ...old,
        answer: a.mentioned === true ? old.answer : { count: 0, excerpts: [] },
        sources: { count: 0, excerpts: [] },
        recommendation:
          a.recommendation === 'unknown'
            ? a.mentioned === true
              ? 'mention'
              : 'none'
            : a.recommendation,
        sentiment: a.sentiment,
        evidence: a.sentimentEvidence ?? a.recommendationEvidence ?? a.mentionEvidence ?? '',
        reason: a.reason,
        position: a.position ?? '未知',
        impressions: a.impressions.map((v) => v.text),
        method: `Hermes外部分析（${r.analysis.ruleVersion}）+ 本地确定性校验`
      };
      // Existing detector computes source occurrences; reference text never affects final-answer counts.
      const referenceText = s.sources.map((v) => `${v.title}\n${v.snippet ?? ''}`).join('\n');
      s.analyses[t.id].sources = detect(referenceText, t);
    }
    // Preserve existing peer extraction, supplement only evidenced new entities, deduplicate canonical aliases.
    s.peers = s.peers.filter(
      (v) => v.id !== target || r.analysis.targets[target].mentioned === true
    );
    const own = s.peers.find((v) => v.id === target);
    if (own) own.recommendation = s.analyses[target].recommendation;
    for (const peer of r.analysis.peers.filter((v) => v.kind === target)) {
      const known = entities.find(
        (v) => v.kind === target && (v.name === peer.name || v.aliases.includes(peer.name))
      );
      const id = known?.id ?? `import-${target}-${sha256(peer.name).slice(0, 24)}`;
      if (id === target) continue;
      const position = cleanAnswer(r.answerMarkdown).text.indexOf(peer.name);
      const item = {
        id,
        name: known?.name ?? peer.name,
        nature: known?.nature ?? ('unknown' as const),
        count: cleanAnswer(r.answerMarkdown).text.split(peer.name).length - 1,
        evidence: peer.evidence,
        recommendation: peer.recommendation,
        position
      };
      const i = s.peers.findIndex((v) => v.id === id);
      if (i < 0) s.peers.push(item);
      else
        s.peers[i] = {
          ...s.peers[i],
          evidence: item.evidence,
          recommendation: item.recommendation
        };
    }
    s.geo = {
      taskId: r.taskId,
      channel: r.channel,
      collectionStatus: r.collection.status,
      model: r.model.id,
      family: resolveAIModel(r.model.id)?.id ?? `unknown:${r.model.id}`,
      provider: r.model.provider,
      monitoredAt: r.monitoredAt,
      questionCategory: r.question.category,
      formatVersion: r.formatVersion,
      analysisRuleVersion: r.analysis.ruleVersion,
      analysisStatus: r.analysis.status,
      answerHash: r.raw.sha256,
      explicitlyRecommended: r.analysis.targets[target].explicitlyRecommended,
      inlineSourceStatus: r.sources.inlineStatus,
      searchSourceStatus: r.sources.searchStatus,
      detectedAnswerOccurrences
    };
    s.warnings = [
      ...s.warnings,
      `采集渠道Tabbit / 模型${r.model.id}；不代表厂商原生网页产品体验。`,
      `正文信源：${r.sources.inlineStatus}；搜索参考资料：${r.sources.searchStatus}。`,
      ...r.sources.errors,
      ...r.analysis.errors
    ];
    if (['direct_evaluation', 'other'].includes(r.question.category))
      s.warnings.push('该问题不属于自然推荐，不进入自然核心指标及趋势。');
    result.push(s);
  }
  return result;
}
