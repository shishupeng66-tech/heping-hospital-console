export type Range = '7d' | '30d' | '12m';
export interface ActivityPeriod {
  label: string;
  start: string;
  end: string;
  count: number | null;
  revenue: number | null;
  budget: number | null;
  conversion: number | null;
  budgetMissing: number;
  undated: number;
  target: number | null;
  completion: number | null;
  delta: null;
  trend: { label: string; revenue: number | null }[];
  countSpark: (number | null)[];
  conversionSpark: (number | null)[];
  budgetSpark: (number | null)[];
  departments: { name: string; value: number; share: number }[];
  recent: ActivitySummary[];
  ranking: ActivitySummary[];
}
export interface ActivitySummary {
  id: string;
  name: string;
  department: string;
  date: string;
  amount: number | null;
  share: number;
}
export interface OverviewData {
  activitySyncedAt: string | null;
  periods: Record<Range, ActivityPeriod>;
  geo: {
    date: string | null;
    mention: number;
    notMention: number;
    valid: number;
    rate: number | null;
  };
  reputation: {
    updatedAt: string | null;
    rows: {
      label: string;
      platform: string;
      kind: 'works' | 'comments';
      positive: number | null;
      neutral: number | null;
      negative: number | null;
    }[];
    alerts: {
      id: string;
      text: string;
      time: string;
      type: 'positive' | 'negative';
      href: string;
    }[];
  };
  unavailable: string[];
}
export const money = (value: number | null) =>
  value === null
    ? '暂无数据'
    : `${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(value / 10000)}万`;
export const count = (value: number | null) =>
  value === null ? '暂无数据' : value.toLocaleString('zh-CN');
