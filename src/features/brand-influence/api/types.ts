export type { TargetId } from '../../../lib/brand-influence/config.ts';
import type { TargetId } from '../../../lib/brand-influence/config.ts';
export interface Hit {
  count: number;
  excerpts: string[];
}
export type Recommendation = 'solo' | 'listed' | 'mention' | 'none';
export type Sentiment = 'positive' | 'neutral' | 'negative' | 'none' | 'unknown';
export interface BrandAnalysis {
  answer: Hit;
  queries: Hit;
  sources: Hit;
  process: Hit;
  recommendation: Recommendation;
  sentiment: Sentiment;
  evidence: string;
  reason: string;
  position: string;
  impressions: string[];
  method: string;
}
export interface Reference {
  id: string;
  rank: number | null;
  title: string;
  url: string | null;
  domain: string;
  snippet: string | null;
  published: string | null;
  cited: boolean | null;
  kind: 'article' | 'map' | 'image' | 'icon' | 'other';
}
export interface SearchRound {
  name: string;
  queries: string[];
  queryOrigin: string;
  results: { title: string; url: string | null; snippet: string | null }[];
}
export interface PeerMention {
  id: string;
  name: string;
  nature: 'public' | 'private' | 'unknown';
  count: number;
  evidence: string;
  recommendation: Recommendation;
  position: number;
}
export interface GeoProvenance {
  taskId: string;
  channel: 'tabbit';
  collectionStatus?: 'complete' | 'partial' | 'failed';
  model: string;
  /** Registry family; optional for snapshots imported before model registry support. */
  family?: string;
  provider: string;
  monitoredAt: string;
  questionCategory:
    | 'natural_hospital'
    | 'natural_professor'
    | 'natural_combined'
    | 'direct_evaluation'
    | 'other';
  formatVersion: string;
  analysisRuleVersion: string;
  analysisStatus: 'complete' | 'partial' | 'failed';
  answerHash: string;
  explicitlyRecommended: boolean | null;
  inlineSourceStatus: string;
  searchSourceStatus: string;
  detectedAnswerOccurrences: Record<TargetId, number>;
}
export interface Sample {
  geo?: GeoProvenance;
  id: string;
  platform: string;
  date: string;
  query: string;
  target: TargetId;
  valid: boolean;
  status: string;
  answer: string;
  shareLink: string | null;
  elapsedMs: number | null;
  credits: number | null;
  sources: Reference[];
  rounds: SearchRound[];
  process: { type: string; text: string }[];
  analyses: Record<TargetId, BrandAnalysis>;
  peers: PeerMention[];
  removedComponents: number;
  warnings: string[];
  candidates: string[];
}
export interface BrandDataset {
  version: number;
  importedAt: string;
  fingerprint: string;
  targets: { id: TargetId; name: string; keyword: string; question: string }[];
  platforms: { id: string; name: string }[];
  samples: Sample[];
  limitations: string[];
}
export interface PeerRow {
  id: string;
  name: string;
  own: boolean;
  nature: string;
  mentions: number;
  rate: number | null;
  share: number | null;
  solo: number;
  platforms: number;
  rank: number | null;
  sampleIds: string[];
}
