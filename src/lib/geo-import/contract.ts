import { z } from 'zod';
import { cleanAnswer, detect, safeUrl } from '../brand-influence/parse.ts';
import { targets } from '../brand-influence/config.ts';
const text = z.string().min(1).max(20000);
const nullableText = z.string().max(20000).nullable();
const timestamp = z.iso.datetime({ offset: true });
const url = z.string().refine((v) => safeUrl(v) !== null, '需要无账号密码的http/https链接');
const recommendation = z.enum(['solo', 'listed', 'mention', 'none', 'unknown']);
const sentiment = z.enum(['positive', 'neutral', 'negative', 'none', 'unknown']);
const evidence = nullableText;
const targetAnalysis = z
  .object({
    mentioned: z.boolean().nullable(),
    mentionEvidence: evidence,
    explicitlyRecommended: z.boolean().nullable(),
    recommendation,
    recommendationEvidence: evidence,
    sentiment,
    sentimentEvidence: evidence,
    reason: z.string().max(20000),
    position: nullableText,
    impressions: z.array(z.object({ text, evidence: text }).strict()).max(100)
  })
  .strict();
const reference = z
  .object({
    index: z.number().int().positive(),
    title: nullableText,
    url: url.nullable(),
    citationMarker: nullableText,
    snippet: nullableText,
    publisher: nullableText,
    cited: z.boolean().nullable()
  })
  .strict();
const sourceStatus = z.enum(['complete', 'partial', 'not_provided', 'not_collected']);
export const geoImportSchema = z
  .object({
    formatVersion: z.literal('geo-import/1'),
    taskId: z.string().min(1).max(160),
    monitorDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((v) => {
        const d = new Date(v + 'T00:00:00Z');
        return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
      }, '无效日历日期'),
    monitoredAt: timestamp,
    question: z
      .object({
        text,
        category: z.enum([
          'natural_hospital',
          'natural_professor',
          'natural_combined',
          'direct_evaluation',
          'other'
        ]),
        targets: z
          .array(z.enum(['hospital', 'professor']))
          .min(1)
          .max(2)
      })
      .strict(),
    channel: z.literal('tabbit'),
    model: z
      .object({ id: z.string().min(1).max(200), provider: z.string().min(1).max(100) })
      .strict(),
    collection: z
      .object({
        status: z.enum(['complete', 'partial', 'failed']),
        conversationUrl: url.nullable(),
        startedAt: timestamp.nullable(),
        completedAt: timestamp.nullable(),
        durationSeconds: z.number().nonnegative().nullable()
      })
      .strict(),
    raw: z
      .object({ filePath: z.string().min(1).max(4096), sha256: z.string().regex(/^[a-f0-9]{64}$/) })
      .strict(),
    answerMarkdown: z.string().max(2_000_000),
    analysis: z
      .object({
        status: z.enum(['complete', 'partial', 'failed']),
        ruleVersion: z.string().min(1).max(100),
        analyzedAt: timestamp.nullable(),
        engine: z.object({ provider: text, model: text }).strict().nullable(),
        errors: z.array(text).max(100),
        targets: z.object({ hospital: targetAnalysis, professor: targetAnalysis }).strict(),
        peers: z
          .array(
            z
              .object({
                kind: z.enum(['hospital', 'professor']),
                name: text,
                evidence: text,
                nature: z.enum(['public', 'private', 'unknown']),
                recommendation: z.enum(['solo', 'listed', 'mention', 'none']),
                recommendationEvidence: evidence
              })
              .strict()
          )
          .max(500)
      })
      .strict(),
    sources: z
      .object({
        inlineStatus: sourceStatus,
        searchStatus: sourceStatus,
        inlineCitations: z.array(reference).max(2000),
        searchReferences: z.array(reference).max(2000),
        errors: z.array(text).max(100)
      })
      .strict()
  })
  .strict()
  .superRefine((r, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
    const time = Date.parse(r.monitoredAt);
    if (!Number.isFinite(time)) return;
    const date = new Date(time + 8 * 3600_000).toISOString().slice(0, 10);
    if (date !== r.monitorDate) issue('monitorDate与monitoredAt的北京时间日期不一致');
    const category = r.question.category;
    const ts = new Set(r.question.targets);
    if (ts.size !== r.question.targets.length) issue('question.targets重复');
    if (
      (category === 'natural_hospital' && (ts.size !== 1 || !ts.has('hospital'))) ||
      (category === 'natural_professor' && (ts.size !== 1 || !ts.has('professor'))) ||
      (category === 'natural_combined' && ts.size !== 2)
    )
      issue('问题类别与目标分母不一致');
    if (category.startsWith('natural_') && targets.some((t) => r.question.text.includes(t.keyword)))
      issue('主动带品牌的问题不能归入自然推荐');
    if (
      r.collection.startedAt &&
      r.collection.completedAt &&
      Date.parse(r.collection.completedAt) < Date.parse(r.collection.startedAt)
    )
      issue('回答结束时间早于开始时间');
    const cleaned = cleanAnswer(r.answerMarkdown);
    const verbatim = (v: string | null) =>
      !!v &&
      (r.answerMarkdown.includes(v) || cleaned.markdown.includes(v) || cleaned.text.includes(v)) &&
      !!cleanAnswer(v).text &&
      cleaned.text.includes(cleanAnswer(v).text);
    for (const t of targets) {
      const a = r.analysis.targets[t.id];
      for (const v of [a.mentionEvidence, a.recommendationEvidence, a.sentimentEvidence])
        if (v !== null && !verbatim(v)) issue(`${t.id}依据不是回答原文子串`);
      if (
        a.mentioned === true &&
        (!verbatim(a.mentionEvidence) ||
          !detect(cleaned.text, t).count ||
          !a.mentionEvidence?.includes(t.keyword))
      )
        issue(`${t.id}提及缺少有效正文关键词或品牌证据`);
      if (
        a.mentioned !== true &&
        (a.explicitlyRecommended === true ||
          ['solo', 'listed'].includes(a.recommendation) ||
          !['none', 'unknown'].includes(a.sentiment) ||
          a.impressions.length)
      )
        issue(`${t.id}未确认提及不得填推荐或评价`);
      if (
        (['solo', 'listed'].includes(a.recommendation) || a.explicitlyRecommended === true) &&
        !verbatim(a.recommendationEvidence)
      )
        issue(`${t.id}推荐缺少原文证据`);
      if (a.mentioned === true && a.recommendation === 'none')
        issue(`${t.id}已确认提及不能标为none`);
      if (a.recommendation === 'solo' && a.explicitlyRecommended !== true)
        issue(`${t.id}单独推荐须明确推荐`);
      if (
        ['positive', 'neutral', 'negative'].includes(a.sentiment) &&
        !verbatim(a.sentimentEvidence)
      )
        issue(`${t.id}评价缺少原文证据`);
      for (const v of a.impressions)
        if (!verbatim(v.evidence)) issue(`${t.id}品牌印象缺少原文依据`);
    }
    const peers = new Set<string>();
    for (const p of r.analysis.peers) {
      const key = `${p.kind}:${p.name}`;
      if (peers.has(key)) issue('同行对象重复');
      peers.add(key);
      if (!verbatim(p.evidence) || !p.evidence.includes(p.name) || !cleaned.text.includes(p.name))
        issue('同行名称与证据不在最终正文');
      if (p.recommendationEvidence !== null && !verbatim(p.recommendationEvidence))
        issue('同行推荐依据不在正文');
      if (['solo', 'listed'].includes(p.recommendation) && !verbatim(p.recommendationEvidence))
        issue('同行推荐缺少依据');
    }
    for (const [status, refs] of [
      [r.sources.inlineStatus, r.sources.inlineCitations],
      [r.sources.searchStatus, r.sources.searchReferences]
    ] as const) {
      if (new Set(refs.map((s) => s.index)).size !== refs.length) issue('信源序号重复');
      if (['not_provided', 'not_collected'].includes(status) && refs.length)
        issue('信源缺失状态与非空资料矛盾');
      if (status === 'partial' && !r.sources.errors.length) issue('信源不完整需说明异常');
      for (const ref of refs)
        if (ref.citationMarker !== null && !r.answerMarkdown.includes(ref.citationMarker))
          issue('信源引用标记不在原始正文');
    }
  });
export type GeoImportRecord = z.infer<typeof geoImportSchema>;
