import { aggregateActivities } from '../../activities/api/aggregate.ts';
import { aggregateBrand, isNaturalSample } from '../../brand-influence/api/aggregate.ts';
import { reputationView } from '../../../lib/reputation/aggregate.ts';
import type { ActivityDashboardData, ParsedActivities } from '../../activities/api/types.ts';
import type { BrandDataset } from '../../brand-influence/api/types.ts';
import type { ReputationDataset } from '../../reputation/api/types.ts';
import type { ActivityPeriod, OverviewData, Range, ActivitySummary } from './types.ts';

const shift = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const today = (now: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(now));
function period(parsed: ParsedActivities | null, range: Range, day: string): ActivityPeriod {
  const annual = range === '12m',
    year = parsed?.year ?? Number(day.slice(0, 4));
  const start = annual ? `${year}-01-01` : shift(day, range === '7d' ? -6 : -29);
  const end = annual ? `${year}-12-31` : day;
  const label = annual ? `${year}年累计` : `${start.slice(5)}—${end.slice(5)}`;
  const empty: ActivityPeriod = {
    label,
    start,
    end,
    count: null,
    revenue: null,
    budget: null,
    conversion: null,
    target: null,
    completion: null,
    delta: null,
    budgetMissing: 0,
    undated: 0,
    trend: [],
    countSpark: [],
    conversionSpark: [],
    budgetSpark: [],
    departments: [],
    recent: [],
    ranking: []
  };
  if (!parsed) return empty;
  // Annual view is exactly the activity dashboard's full source-year scope. Daily
  // views use start date, never prorate ambiguous ranges or allocate money to days.
  const rows = parsed.activities.filter(
    (a) =>
      a.year === year &&
      (annual || (a.dateStart !== null && a.dateStart >= start && a.dateStart <= end))
  );
  const selected = { ...parsed, activities: rows };
  const stats = aggregateActivities(selected, { year, month: null, department: null });
  const maxRevenue = Math.max(0, ...stats.ranking.map((a) => a.revenue ?? 0));
  const summary = (a: (typeof rows)[number]): ActivitySummary => ({
    id: a.id,
    name: a.theme,
    department: a.department,
    date: a.dateLabel || '日期缺失',
    amount: a.revenue,
    share: maxRevenue > 0 && a.revenue !== null ? (a.revenue / maxRevenue) * 100 : 0
  });
  const buckets = annual
    ? stats.trend.map((t) => ({
        label: t.name,
        revenue: t.revenue,
        count: t.count,
        conversion: t.conversion,
        budget: t.budget
      }))
    : Array.from({ length: range === '7d' ? 7 : 30 }, (_, i) => {
        const date = shift(start, i);
        const daily = aggregateActivities(
          { ...selected, activities: rows.filter((a) => a.dateStart === date) },
          { year, month: null, department: null }
        );
        return {
          label: date.slice(5),
          revenue: daily.revenue.value,
          count: daily.count || null,
          conversion: daily.conversion.value,
          budget: daily.budget.value
        };
      });
  const target = annual ? stats.revenueTarget : null; // No daily targets exist; never prorate an annual/monthly goal.
  return {
    ...empty,
    count: stats.count,
    revenue: stats.revenue.value,
    budget: stats.budget.value,
    conversion: stats.conversion.value,
    budgetMissing: stats.budget.missing,
    undated: parsed.activities.filter((a) => a.year === year && !a.dateStart).length,
    target,
    completion:
      target !== null && target > 0 && stats.revenue.value !== null
        ? (stats.revenue.value / target) * 100
        : null,
    trend: buckets.map((b) => ({ label: b.label, revenue: b.revenue })),
    countSpark: buckets.map((b) => b.count),
    conversionSpark: buckets.map((b) => b.conversion),
    budgetSpark: buckets.map((b) => b.budget),
    departments: stats.departments
      .filter((d) => d.revenue !== null)
      .toSorted((a, b) => b.revenue! - a.revenue! || a.name.localeCompare(b.name, 'zh-CN'))
      .slice(0, 5)
      .map((d) => ({
        name: d.name,
        value: d.revenue!,
        share: stats.revenue.value ? (d.revenue! / stats.revenue.value) * 100 : 0
      })),
    recent: rows
      .filter((a) => a.dateStart && a.dateStart <= day)
      .toSorted((a, b) => b.dateStart!.localeCompare(a.dateStart!) || b.row - a.row)
      .slice(0, 5)
      .map(summary),
    ranking: stats.ranking
      .filter((a) => a.revenue !== null)
      .slice(0, 5)
      .map(summary)
  };
}
export function buildOverview(
  activity: ActivityDashboardData | null,
  brand: BrandDataset | null,
  reputation: ReputationDataset | null,
  now = new Date().toISOString(),
  unavailable: string[] = []
): OverviewData {
  const day = today(now);
  const periods = Object.fromEntries(
    (['7d', '30d', '12m'] as Range[]).map((range) => [
      range,
      period(activity?.parsed ?? null, range, day)
    ])
  ) as Record<Range, ActivityPeriod>;
  // The normalized format has monitoring-day precision, but no finer batch ID.
  // Use the latest valid hospital monitoring day, never the import timestamp.
  const date =
    brand?.samples
      .filter((s) => s.target === 'hospital' && isNaturalSample(s))
      .map((s) => s.date)
      .toSorted()
      .at(-1) ?? null;
  const geo =
    brand && date
      ? aggregateBrand(brand, { target: 'hospital', start: date, end: date, platform: 'all' })
      : null;
  const rows: OverviewData['reputation']['rows'] = [];
  const alerts: OverviewData['reputation']['alerts'] = [];
  for (const platform of ['xiaohongshu', 'douyin'] as const) {
    const loaded =
      !!reputation?.posts.some((p) => p.platform === platform) || !!reputation?.imports?.[platform];
    const view = reputation ? reputationView(reputation, 'hospital', platform, 0, now) : null;
    for (const kind of ['works', 'comments'] as const) {
      const distribution = kind === 'works' ? view?.postStats : view?.commentStats;
      rows.push({
        label: `${platform === 'xiaohongshu' ? '小红书' : '抖音'}${kind === 'works' ? '作品' : '评论'}`,
        platform,
        kind,
        positive: loaded ? (distribution?.positive ?? 0) : null,
        neutral: loaded ? (distribution?.neutral ?? 0) : null,
        negative: loaded ? (distribution?.negative ?? 0) : null
      });
    }
    if (reputation)
      for (const target of ['hospital', 'professor'] as const) {
        const current = reputationView(reputation, target, platform, 0, now);
        for (const a of current.alerts.filter((a) => a.assessment.status !== '已处理')) {
          const history = reputation.alertHistory?.find((h) => h.id === a.id);
          alerts.push({
            id: a.id,
            text: `${a.type === 'positive' ? '正向传播' : '负面预警'} · ${target === 'hospital' ? '和平眼科' : '郭海科'} · ${a.post.title || a.text}`,
            time: history?.foundAt || a.foundAt,
            type: a.type,
            href: `/dashboard/reputation/${platform}`
          });
        }
      }
  }
  return {
    activitySyncedAt: activity?.syncedAt ?? null,
    periods,
    geo: {
      date,
      mention: geo?.mention.length ?? 0,
      notMention: (geo?.valid.length ?? 0) - (geo?.mention.length ?? 0),
      valid: geo?.valid.length ?? 0,
      rate: geo?.mentionRate ?? null
    },
    reputation: {
      updatedAt: reputation?.importedAt ?? null,
      rows,
      alerts: [...new Map(alerts.map((a) => [a.id, a])).values()]
        .toSorted((a, b) => b.time.localeCompare(a.time) || a.id.localeCompare(b.id))
        .slice(0, 4)
    },
    unavailable
  };
}
