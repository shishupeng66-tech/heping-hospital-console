import type {
  ActivityRecord,
  ParsedActivities,
  DashboardFilters,
  MetricTotal,
  TrendPoint,
  DepartmentStats,
  MetricKey
} from './types';
export function sumKnown(
  records: ActivityRecord[],
  metric: 'budget' | 'revenue' | 'conversion' | 'participation'
): MetricTotal {
  const known = records.filter((r) => r[metric] !== null);
  return {
    value: known.length
      ? Math.round(known.reduce((sum, r) => sum + r[metric]!, 0) * 100) / 100
      : null,
    known: known.length,
    missing: records.length - known.length
  };
}
export function filterActivities(parsed: ParsedActivities, filters: DashboardFilters) {
  return parsed.activities.filter(
    (a) =>
      a.year === filters.year &&
      (filters.month === null || a.month === filters.month) &&
      (filters.department === null || a.department === filters.department)
  );
}
export function aggregateActivities(parsed: ParsedActivities, filters: DashboardFilters) {
  const activities = filterActivities(parsed, filters);
  const departments = [...new Set(activities.map((a) => a.department))]
    .map((name) => {
      const rows = activities.filter((a) => a.department === name);
      return {
        name,
        count: rows.length,
        budget: sumKnown(rows, 'budget').value,
        revenue: sumKnown(rows, 'revenue').value,
        conversion: sumKnown(rows, 'conversion').value
      } satisfies DepartmentStats;
    })
    .toSorted((a, b) => b.count - a.count);
  const target = (metric: MetricKey) =>
    filters.department !== null
      ? null
      : filters.month === null
        ? (parsed.annual.find((g) => g.metric === metric)?.target ?? null)
        : (parsed.monthly.find((m) => m.month === filters.month && m.metric === metric)?.target ??
          null);
  const trend = Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const rows = activities.filter((a) => a.month === month);
    const visible = filters.month === null || filters.month === month;
    const monthly = (metric: MetricKey) =>
      visible && filters.department === null
        ? (parsed.monthly.find((m) => m.month === month && m.metric === metric)?.target ?? null)
        : null;
    return {
      month,
      name: `${month}月`,
      count: visible && rows.length ? rows.length : null,
      revenue: visible ? sumKnown(rows, 'revenue').value : null,
      budget: visible ? sumKnown(rows, 'budget').value : null,
      conversion: visible ? sumKnown(rows, 'conversion').value : null,
      countTarget: monthly('count'),
      revenueTarget: monthly('revenue'),
      budgetTarget: monthly('budget'),
      conversionTarget: monthly('conversion')
    } satisfies TrendPoint;
  });
  const comparison = Array.from({ length: 12 }, (_, i) => {
    const rows = parsed.activities.filter((a) => a.month === i + 1);
    const sourceCount = parsed.monthly.find((m) => m.month === i + 1 && m.metric === 'count');
    const sourceRevenue = parsed.monthly.find((m) => m.month === i + 1 && m.metric === 'revenue');
    return {
      month: i + 1,
      detailCount: rows.length || null,
      summaryCount: sourceCount?.actual ?? null,
      detailRevenue: sumKnown(rows, 'revenue').value,
      summaryRevenue: sourceRevenue?.actual ?? null,
      countDifference:
        sourceCount?.actual === null || sourceCount?.actual === undefined
          ? null
          : rows.length - sourceCount.actual,
      revenueDifference:
        sourceRevenue?.actual === null || sourceRevenue?.actual === undefined || !rows.length
          ? null
          : Math.round((sumKnown(rows, 'revenue').value! - sourceRevenue.actual) * 100) / 100
    };
  });
  return {
    activities,
    departments,
    trend,
    count: activities.length,
    revenue: sumKnown(activities, 'revenue'),
    budget: sumKnown(activities, 'budget'),
    conversion: sumKnown(activities, 'conversion'),
    participation: sumKnown(activities, 'participation'),
    countTarget: target('count'),
    revenueTarget: target('revenue'),
    ranking: activities.toSorted(
      (a, b) => (b.revenue ?? -Infinity) - (a.revenue ?? -Infinity) || a.row - b.row
    ),
    comparison
  };
}
