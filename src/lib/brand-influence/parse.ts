import { createHash } from 'node:crypto';
import { targets, platforms, entities, type TargetId } from './config.ts';
import { annotations } from './annotations.ts';
import type {
  Sample,
  BrandAnalysis,
  Hit,
  Reference,
  SearchRound,
  BrandDataset
} from '../../features/brand-influence/api/types.ts';
type Json = Record<string, unknown>;
const object = (v: unknown): Json =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {};
const array = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
export function safeUrl(value: unknown): string | null {
  try {
    const url = new URL(str(value));
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
export function cleanAnswer(input: string): { markdown: string; text: string; removed: number } {
  let removed = 0;
  let markdown = input
    .replace(/::dqa:quote:[\s\S]*?::/g, () => {
      removed++;
      return '';
    })
    .replace(/!\[[^\]]*\]\([^\n]*?\)/g, () => {
      removed++;
      return '';
    })
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, () => {
      removed++;
      return '';
    })
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u200b-\u200d\ufeff]/g, '');
  // This export includes map controls/cards as text, after its main hospital section.
  markdown = markdown
    .replace(/^4\.0复旦[^\n]*[\s\S]*?(?=^## |$(?![\s\S]))/gm, () => {
      removed++;
      return '';
    })
    .replace(/^.*(?:Use two fingers to move the map|Use ctrl \+ scroll to zoom the map).*$/gm, '')
    .replace(/^名医汇\+\d+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const text = markdown
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[(?:reference|citation):\d+\]/g, '')
    .replace(/[*_#`]/g, '')
    .replace(/\\([.-])/g, '$1');
  return { markdown, text, removed };
}
export function detect(text: string, target: (typeof targets)[number]): Hit {
  const excerpts: string[] = [];
  let count = 0,
    start = 0;
  while ((start = text.indexOf(target.keyword, start)) !== -1) {
    const tail = text.slice(start, start + 24);
    if (!target.excluded.some((v) => tail.startsWith(v))) {
      count++;
      if (excerpts.length < 12)
        excerpts.push(text.slice(Math.max(0, start - 45), start + target.keyword.length + 90));
    }
    start += target.keyword.length;
  }
  return { count, excerpts };
}
export function sourceKind(url: string | null, title: string): Reference['kind'] {
  if (!url) return 'other';
  if (/mapbox\.com|google\.[^/]+\/maps|amap\.com|maps\.apple/.test(url)) return 'map';
  if (/favicon|\/s2\/favicons|\.ico(?:\?|$)/i.test(url)) return 'icon';
  if (/images\.openai\.com|\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(url)) return 'image';
  return title === '空' ? 'other' : 'article';
}
function questionTarget(query: string): TargetId {
  if (query === targets[0].question) return 'hospital';
  if (query === targets[1].question) return 'professor';
  throw new Error('未配置的监测问题；请先确认问题分类，禁止按关键词推测统计分母');
}
export function parseSample(input: unknown, filename: string): Sample {
  const root = object(input),
    ent = object(object(root.data).ent),
    raw = object(ent.raw_result);
  const platform = str(raw.platform) || str(ent.platform);
  if (!platforms.some((p) => p.id === platform)) throw new Error(`未知平台：${filename}`);
  const query = str(raw.query) || str(ent.query),
    target = questionTarget(query);
  const date = (str(raw.monitorDate) || str(ent.monitor_date)).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('无有效监测日期');
  // One canonical answer only. Never concatenate ent.answer / result_json duplicates.
  const cleaned = cleanAnswer(str(raw.rawContent) || str(ent.answer));
  const valid = raw.success === true && cleaned.text.trim().length > 0;
  const id = `${platform}-${date}-${target}`;
  const sources: Reference[] = array(raw.references).map((v, i) => {
    const r = object(v),
      url = safeUrl(r.url),
      title = str(r.title) || '未返回标题';
    return {
      id: `${id}-ref-${i}`,
      rank: typeof r.rank === 'number' ? r.rank : null,
      title,
      url,
      domain: url ? new URL(url).hostname.replace(/^www\./, '') : str(r.domain) || '未返回',
      snippet: str(r.snippet) || null,
      published: str(r.publishTime) || null,
      cited: typeof r.cited === 'boolean' ? r.cited : null,
      kind: sourceKind(url, title)
    };
  });
  const rounds: SearchRound[] = [],
    process: Sample['process'] = [];
  for (const value of array(raw.agentSteps)) {
    const step = object(value),
      type = str(step.type);
    if (type === 'search') {
      const explicit = array(step.queries).map(str).filter(Boolean);
      const quoted = [...str(step.summary).matchAll(/“([^”]+)”/g)].map((m) => m[1]);
      rounds.push({
        name: str(step.name) || '搜索',
        queries: explicit.length ? explicit : quoted,
        queryOrigin: explicit.length
          ? '结构化 queries'
          : quoted.length
            ? '采集搜索摘要中的原始引号文本'
            : '未返回具体搜索词（思考中的计划不视为实际搜索词）',
        results: array(step.results).map((v) => {
          const r = object(v);
          return { title: str(r.title), url: safeUrl(r.url), snippet: str(r.snippet) || null };
        })
      });
    }
    const content = str(step.content) || str(step.summary);
    if (content) process.push({ type: type || '过程', text: content });
    else if (type === 'tool')
      process.push({ type: `执行 ${str(step.name)}`, text: JSON.stringify(step.args ?? {}) });
  }
  const analyses = {} as Record<TargetId, BrandAnalysis>;
  for (const t of targets) {
    const answer = detect(valid ? cleaned.text : '', t);
    const mark = annotations.find(
      (a) => a.platform === platform && a.date === date && a.target === t.id && query === t.question
    );
    const verified = mark && cleaned.markdown.includes(mark.evidence);
    analyses[t.id] = {
      answer,
      queries: detect(rounds.flatMap((r) => r.queries).join('\n'), t),
      sources: detect(sources.map((r) => `${r.title}\n${r.snippet ?? ''}`).join('\n'), t),
      process: detect(process.map((p) => p.text).join('\n'), t),
      recommendation: answer.count ? (verified ? mark.recommendation : 'mention') : 'none',
      sentiment: answer.count ? (verified ? mark.sentiment : 'unknown') : 'none',
      evidence: answer.count ? (verified ? mark.evidence : answer.excerpts[0]) : '',
      reason: verified
        ? mark.reason
        : answer.count
          ? '规则命中正文，推荐及评价语义尚未人工标注。'
          : '清洗后的最终正文没有命中核心关键词。',
      position: verified
        ? mark.position
        : answer.count
          ? `正文第 ${cleaned.text.indexOf(t.keyword) + 1} 字符`
          : '未出现',
      impressions: verified && answer.count ? [...mark.impressions] : [],
      method: verified ? '规则检测 + 人工证据标注' : '确定性包含匹配'
    };
  }
  const peers: Sample['peers'] = [];
  for (const e of entities.filter((e) => e.kind === target)) {
    if (e.id === target) {
      const analysis = analyses[target];
      if (analysis.answer.count)
        peers.push({
          id: e.id,
          name: e.name,
          nature: e.nature,
          count: analysis.answer.count,
          evidence: analysis.evidence,
          recommendation: analysis.recommendation,
          position: cleaned.text.indexOf(targets.find((t) => t.id === target)!.keyword)
        });
      continue;
    }
    // Longest alias wins at an overlapping position; aliases never multiply samples.
    const spans: { start: number; end: number }[] = [];
    for (const alias of e.aliases.toSorted((a, b) => b.length - a.length)) {
      let position = 0;
      while ((position = cleaned.text.indexOf(alias, position)) !== -1) {
        const end = position + alias.length;
        if (!spans.some((s) => position < s.end && end > s.start))
          spans.push({ start: position, end });
        position = end;
      }
    }
    if (valid && spans.length) {
      const first = Math.min(...spans.map((s) => s.start));
      peers.push({
        id: e.id,
        name: e.name,
        nature: e.nature,
        count: spans.length,
        evidence: cleaned.text.slice(Math.max(0, first - 50), first + 180),
        recommendation: 'mention',
        position: first
      });
    }
  }
  const candidates = [
    ...new Set(
      [...cleaned.markdown.matchAll(/\*\*([^*\n]{2,70})\*\*/g)].flatMap((m) =>
        m[1].split(/[、／/]/)
      )
    )
  ].filter((v) => (target === 'professor' ? /^[\u4e00-\u9fff]{2,3}$/.test(v) : v.includes('医院')));
  const warnings = ['所有模型描述仅为采集样本，不是经核实的医疗事实。'];
  if (markMismatch(platform, date, target, cleaned.markdown))
    warnings.push('人工标注原文发生变化，已停止使用旧标注。');
  if (platform === 'deepseek' || platform === 'yuanbao')
    warnings.push('正文引用编号与信源 rank 未确认一一对应，不自动关联。');
  if (!rounds.length) warnings.push('未返回结构化搜索轮次，不据此推测没有检索。');
  return {
    id,
    platform,
    date,
    query,
    target,
    valid,
    status: valid ? '采集成功' : '采集失败',
    answer: cleaned.markdown,
    shareLink: safeUrl(raw.shareLink) || safeUrl(ent.share_link),
    elapsedMs: Number(raw.elapsedMs) || 0,
    credits: Number(ent.credits) || 0,
    sources,
    rounds,
    process,
    analyses,
    peers,
    removedComponents: cleaned.removed,
    warnings,
    candidates
  };
}
function markMismatch(platform: string, date: string, target: TargetId, answer: string) {
  const m = annotations.find(
    (a) => a.platform === platform && a.date === date && a.target === target
  );
  return !!m && !answer.includes(m.evidence);
}
export function parseDataset(
  inputs: { name: string; value: unknown }[],
  now = new Date().toISOString()
): BrandDataset {
  const samples = inputs.map((i) => parseSample(i.value, i.name));
  if (new Set(samples.map((s) => s.id)).size !== samples.length)
    throw new Error('重复监测样本，拒绝重复计数');
  return {
    version: 1,
    importedAt: now,
    fingerprint: createHash('sha256').update(JSON.stringify(inputs)).digest('hex'),
    targets: targets.map(({ id, name, keyword, question }) => ({ id, name, keyword, question })),
    platforms: [...platforms],
    samples,
    limitations: [
      `本地导入 ${samples.length} 份样本、${new Set(samples.map((s) => s.date)).size} 个真实日期，不代表平台整体表现；不生成无来源的历史涨跌。`,
      '同行实体来自全部最终回答的候选发现与人工校验词典；后续新名称需要复核，声量仅限已识别对象。',
      '同行单独推荐次数未逐条语义复核时显示未评估，不将普通提及自动视为推荐。',
      '医院性质尚未独立核验，统一标记待确认；模型原文中的性质描述不直接作为官方依据。',
      `${samples.reduce((n, s) => n + s.sources.length, 0)} 为原始返回信源记录数，未跨平台去重；非文章资源单独分类。引用状态未返回时不视为未引用。`
    ]
  };
}
