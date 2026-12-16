import type { BrandDataset, TargetId, PeerRow, Sample } from './types.ts';
export interface BrandFilters {
  target: TargetId;
  start: string;
  end: string;
  platform: string;
}
const percent = (n: number, d: number) => (d ? (n / d) * 100 : null);
// Legacy samples have no provenance and retain their accepted denominator.
export function isNaturalSample(s: Sample): boolean {
  return s.valid && (!s.geo || s.geo.questionCategory.startsWith('natural_'));
}
export function aggregateBrand(data: BrandDataset, f: BrandFilters) {
  const records = data.samples.filter(
    (s) =>
      s.target === f.target &&
      s.date >= f.start &&
      s.date <= f.end &&
      (f.platform === 'all' || s.platform === f.platform)
  );
  const valid = records.filter(isNaturalSample);
  const mention = valid.filter((s) => s.analyses[f.target].answer.count > 0);
  const solo = valid.filter((s) => s.analyses[f.target].recommendation === 'solo');
  const evaluated = mention.filter((s) =>
    ['positive', 'neutral', 'negative'].includes(s.analyses[f.target].sentiment)
  );
  const positive = evaluated.filter((s) => s.analyses[f.target].sentiment === 'positive');
  const total = valid.reduce((n, s) => n + s.peers.length, 0);
  const peerMap = new Map<string, PeerRow>();
  const target = data.targets.find((t) => t.id === f.target)!;
  peerMap.set(f.target, {
    id: f.target,
    name: target.name,
    own: true,
    nature: 'unknown',
    mentions: 0,
    rate: percent(0, valid.length),
    share: percent(0, total),
    solo: 0,
    platforms: 0,
    rank: null,
    sampleIds: []
  });
  for (const sample of valid)
    for (const p of sample.peers) {
      const row = peerMap.get(p.id) ?? {
        id: p.id,
        name: p.name,
        own: false,
        nature: p.nature,
        mentions: 0,
        rate: null,
        share: null,
        solo: 0,
        platforms: 0,
        rank: null,
        sampleIds: []
      };
      row.mentions++;
      row.sampleIds.push(sample.id);
      row.solo += p.recommendation === 'solo' ? 1 : 0;
      peerMap.set(row.id, row);
    }
  const peers = [...peerMap.values()].toSorted(
    (a, b) =>
      b.mentions - a.mentions ||
      Number(b.own) - Number(a.own) ||
      a.name.localeCompare(b.name, 'zh-CN')
  );
  for (const p of peers) {
    p.rate = percent(p.mentions, valid.length);
    p.share = percent(p.mentions, total);
    p.rank = p.mentions ? peers.filter((v) => v.mentions > p.mentions).length + 1 : null;
    p.platforms = new Set(
      valid.filter((s) => p.sampleIds.includes(s.id)).map((s) => s.platform)
    ).size;
  }
  const own = peers.find((p) => p.own)!;
  const sources = records.flatMap((sample) =>
    sample.sources.map((source) => ({ ...source, sampleId: sample.id, platform: sample.platform }))
  );
  const articles = sources.filter((s) => s.kind === 'article');
  const domains = [...new Set(articles.map((s) => s.domain))]
    .map((name) => ({ name, count: articles.filter((s) => s.domain === name).length }))
    .toSorted((a, b) => b.count - a.count);
  const trend = [...new Set(valid.map((s) => s.date))].toSorted().map((date) => {
    const day = valid.filter((s) => s.date === date),
      hits = day.filter((s) => s.analyses[f.target].answer.count),
      recommended = day.filter((s) => s.analyses[f.target].recommendation === 'solo');
    const voiceTotal = day.reduce((n, s) => n + s.peers.length, 0);
    return {
      date,
      mention: percent(hits.length, day.length),
      solo: percent(recommended.length, day.length),
      ...Object.fromEntries(
        peers
          .slice(0, 5)
          .concat(own)
          .map((p) => [
            p.id,
            percent(day.filter((s) => s.peers.some((v) => v.id === p.id)).length, voiceTotal)
          ])
      )
    };
  });
  const platformStates = data.platforms.map((p) => {
    const samples = records.filter((s) => s.platform === p.id);
    const successful = samples.filter(isNaturalSample);
    const precedence = ['solo', 'listed', 'mention', 'none'];
    const best = successful.toSorted(
      (a, b) =>
        precedence.indexOf(a.analyses[f.target].recommendation) -
        precedence.indexOf(b.analyses[f.target].recommendation)
    )[0];
    return {
      ...p,
      status: !samples.length
        ? 'untested'
        : !best
          ? samples.some((s) => s.valid && s.geo)
            ? 'non_core'
            : 'failed'
          : best.analyses[f.target].recommendation,
      validSamples: successful.length,
      mentions: successful.filter((s) => s.analyses[f.target].answer.count > 0).length,
      mentionRate: percent(
        successful.filter((s) => s.analyses[f.target].answer.count > 0).length,
        successful.length
      ),
      samples: samples.length,
      sampleIds: samples.map((s) => s.id)
    };
  });
  const impressions = mention.flatMap((s) =>
    s.analyses[f.target].impressions.map((text) => ({ text, platform: s.platform, sampleId: s.id }))
  );
  const impressionTags = [...new Set(impressions.map((v) => v.text))]
    .map((text) => {
      const matches = impressions.filter((v) => v.text === text);
      const sampleIds = [...new Set(matches.map((v) => v.sampleId))];
      return {
        text,
        sampleIds,
        count: sampleIds.length,
        platforms: [...new Set(matches.map((v) => v.platform))]
      };
    })
    .toSorted((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'zh-CN'));
  const auxiliary = (['answer', 'queries', 'sources', 'process'] as const).map((key) => ({
    key,
    samples: valid.filter((s) => s.analyses[f.target][key].count > 0).length,
    count: valid.reduce((n, s) => n + s.analyses[f.target][key].count, 0)
  }));
  return {
    records,
    valid,
    mention,
    solo,
    evaluated,
    positive,
    mentionRate: percent(mention.length, valid.length),
    soloRate: percent(solo.length, valid.length),
    positiveRate: percent(positive.length, evaluated.length),
    peers,
    own,
    totalVoice: total,
    sources,
    articles,
    domains,
    trend,
    platformStates,
    impressions,
    impressionTags,
    auxiliary,
    noEvaluation: valid.length - evaluated.length
  };
}
export function sampleAnswerEvidence(sample: Sample, entityId: string) {
  return sample.peers.find((p) => p.id === entityId)?.evidence ?? '';
}
