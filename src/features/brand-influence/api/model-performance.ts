import { AI_MODELS, resolveAIModel } from '../../../lib/ai-models/registry.ts';
import type { AIModelIdentity } from '../../../lib/ai-models/registry.ts';
import type { BrandDataset, Sample, TargetId } from './types.ts';
import { isNaturalSample } from './aggregate.ts';
export interface ModelPerformanceRow extends AIModelIdentity {
  id: string;
  name: string;
  iconModel: string;
  status: 'ready' | 'untested' | 'failed' | 'non_core' | 'incomplete';
  mentions: number;
  validSamples: number;
  mentionRate: number | null;
  sampleIds: string[];
  latest: string | null;
}
export function sampleModelIdentity(sample: Sample): AIModelIdentity {
  const model = sample.geo?.model;
  const registered = resolveAIModel(model ?? sample.platform);
  return {
    provider: sample.geo?.provider ?? registered?.provider ?? '未知厂商',
    family: registered?.id ?? `unknown:${model ?? sample.platform}`,
    version: model ?? null,
    channel: sample.geo?.channel ?? `native:${sample.platform}`
  };
}
export const modelIdentityKey = (identity: AIModelIdentity) =>
  JSON.stringify([identity.channel, identity.provider, identity.family, identity.version]);
export function modelPerformance(
  data: BrandDataset,
  records: Sample[],
  target: TargetId
): ModelPerformanceRow[] {
  const groups = new Map<
    string,
    { identity: AIModelIdentity; samples: Sample[]; platform: string }
  >();
  // Include identities outside the current filter so temporarily absent models remain selectable.
  for (const sample of data.samples) {
    const identity = sampleModelIdentity(sample);
    const id = modelIdentityKey(identity);
    if (!groups.has(id)) groups.set(id, { identity, samples: [], platform: sample.platform });
  }
  for (const sample of records)
    groups.get(modelIdentityKey(sampleModelIdentity(sample)))?.samples.push(sample);
  const rows: ModelPerformanceRow[] = [...groups].map(([id, { identity, samples, platform }]) => {
    const definition = AI_MODELS.find((entry) => entry.id === identity.family);
    const valid = samples.filter(isNaturalSample);
    const mentions = valid.filter((sample) => sample.analyses[target].answer.count > 0).length;
    return {
      ...identity,
      id,
      name:
        definition?.name ??
        identity.version ??
        data.platforms.find((p) => p.id === platform)?.name ??
        platform,
      iconModel: definition?.id ?? 'unknown',
      status: valid.length
        ? 'ready'
        : !samples.length
          ? 'untested'
          : samples.some((s) => s.valid)
            ? 'non_core'
            : samples.some(
                  (s) =>
                    s.geo &&
                    (s.geo.collectionStatus === 'complete' || s.status.startsWith('采集complete'))
                )
              ? 'incomplete'
              : 'failed',
      mentions,
      validSamples: valid.length,
      mentionRate: valid.length ? (mentions / valid.length) * 100 : null,
      sampleIds: samples.map((sample) => sample.id),
      latest:
        samples
          .map((sample) => sample.geo?.monitoredAt ?? sample.date)
          .toSorted((a, b) => Date.parse(a) - Date.parse(b))
          .at(-1) ?? null
    };
  });
  for (const definition of AI_MODELS) {
    if (rows.some((row) => row.family === definition.id)) continue;
    rows.push({
      id: `registry:${definition.id}`,
      name: definition.name,
      iconModel: definition.id,
      provider: definition.provider,
      family: definition.id,
      version: null,
      channel: 'unconfigured',
      status: 'untested',
      mentions: 0,
      validSamples: 0,
      mentionRate: null,
      sampleIds: [],
      latest: null
    });
  }
  return rows;
}
export function channelName(channel: string) {
  return channel === 'tabbit'
    ? 'Tabbit'
    : channel.startsWith('native:')
      ? '原生平台（历史采样）'
      : '尚未采集';
}
export interface ModelDisplayPreference {
  version: 1;
  order: string[];
  selected: string[];
}
export const modelPreferenceKey = (userId: string) =>
  `geo:model-display:v1:${encodeURIComponent(userId)}`;
export function readModelPreference(value: string | null): ModelDisplayPreference | null {
  try {
    const parsed = JSON.parse(value ?? 'null');
    if (
      parsed?.version !== 1 ||
      !Array.isArray(parsed.order) ||
      !Array.isArray(parsed.selected) ||
      ![...parsed.order, ...parsed.selected].every((v) => typeof v === 'string')
    )
      return null;
    return {
      version: 1,
      order: [...new Set<string>(parsed.order)],
      selected: [...new Set<string>(parsed.selected)].slice(0, 8)
    };
  } catch {
    return null;
  }
}
export function orderedModels(
  rows: ModelPerformanceRow[],
  preference: ModelDisplayPreference | null
) {
  if (!preference)
    return rows.toSorted((a, b) => Number(!!b.sampleIds.length) - Number(!!a.sampleIds.length));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return [
    ...preference.order.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])),
    ...rows.filter((row) => !preference.order.includes(row.id))
  ];
}
export function displayedModels(
  rows: ModelPerformanceRow[],
  preference: ModelDisplayPreference | null
) {
  const ordered = orderedModels(rows, preference);
  return preference
    ? ordered.filter((row) => preference.selected.includes(row.id)).slice(0, 8)
    : ordered.slice(0, 8);
}
