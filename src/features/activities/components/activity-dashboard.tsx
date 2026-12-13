'use client';
import { useMemo, useState } from 'react';
import { useSuspenseQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { parseAsInteger, useQueryState } from 'nuqs';
import { toast } from 'sonner';
import {
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  PieChart,
  Pie,
  BarChart,
  Bar
} from 'recharts';
import PageContainer from '@/components/layout/page-container';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription
} from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell
} from '@/components/ui/table';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { ChartCard, DetailEntry, MetricCard } from '@/components/dashboard/dashboard-primitives';
import { activityQueries, activityMutations } from '../api/queries';
import { aggregateActivities, sumKnown } from '../api/aggregate';
import type {
  ActivityRecord,
  ParsedActivities,
  ActivityDashboardData,
  DepartmentStats
} from '../api/types';
import styles from './activity-dashboard.module.css';
import visuals from '@/components/dashboard/dashboard-visuals.module.css';

type View = 'revenue' | 'count' | 'budget' | 'conversion';
type DepartmentMetric = 'count' | 'revenue' | 'budget' | 'conversion';
type Drawer =
  | { kind: 'records'; title: string; records: ActivityRecord[] }
  | { kind: 'record'; record: ActivityRecord }
  | { kind: 'departments' }
  | { kind: 'summary' }
  | { kind: 'quality' };
const viewNames: Record<View, string> = {
  revenue: '活动业绩',
  count: '活动场次',
  budget: '活动预算',
  conversion: '活动转化'
};
const departmentMetricNames: Record<DepartmentMetric, string> = {
  count: '场次',
  revenue: '业绩',
  budget: '预算',
  conversion: '转化'
};
const colors = Array.from({ length: 5 }, (_, i) => `var(--chart-${i + 1})`);
const number = (n: number | null) =>
  n === null ? '缺失' : n.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
const money = (n: number | null) =>
  n === null
    ? '缺失'
    : Math.abs(n) >= 10000
      ? `${(n / 10000).toLocaleString('zh-CN', { maximumFractionDigits: 2 })}万`
      : `${number(n)}元`;
const exactMoney = (n: number | null) => (n === null ? '未填写' : `¥${number(n)}`);
const completion = (actual: number | null, target: number | null) =>
  actual !== null && target !== null && target > 0
    ? `${((actual / target) * 100).toFixed(1)}%`
    : null;
const compactTick = (value: number) =>
  Math.abs(value) >= 10000 ? `${Math.round(value / 1000) / 10}万` : number(value);
const departmentValue = (d: DepartmentStats, metric: DepartmentMetric) => d[metric];
const departmentValueText = (d: DepartmentStats, metric: DepartmentMetric) => {
  const value = departmentValue(d, metric);
  if (metric === 'count') return `${d.count} 场`;
  return metric === 'conversion' ? number(value) : money(value);
};
// Stack complete department names without diagonal rotation or ellipsis.
function DepartmentAxisTick({
  x = 0,
  y = 0,
  payload
}: {
  x?: number;
  y?: number;
  payload?: { value: string };
}) {
  const label = String(payload?.value ?? '');
  const characters = Array.from(label.replace(/\s/g, ''));
  return (
    <g
      transform={`translate(${x},${y})`}
      className={styles.departmentTick}
      data-department-name={label}
    >
      <title>{label}</title>
      <text textAnchor='middle' aria-label={label}>
        {characters.map((character, index) => (
          <tspan key={index} x={0} dy={index === 0 ? 10 : 11}>
            {character}
          </tspan>
        ))}
      </text>
    </g>
  );
}
function FilterSelect({
  label,
  value,
  onChange,
  options,
  className
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <Select
      value={value}
      items={options}
      onValueChange={(v) => {
        if (v !== null) onChange(v);
      }}
    >
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
function Missing({ children }: { children: React.ReactNode }) {
  return <div className={styles.empty}>{children}</div>;
}
function InfoHint({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger className={visuals.metricHint} aria-label={label}>
        <Icons.info className='size-3.5' />
      </TooltipTrigger>
      <TooltipContent className='max-w-72'>{children}</TooltipContent>
    </Tooltip>
  );
}
export function ActivityDashboard() {
  const { data } = useSuspenseQuery(activityQueries.dashboard());
  const query = useQueryClient();
  const parsed = data.parsed;
  const [month, setMonth] = useQueryState('month', parseAsInteger.withOptions({ shallow: true }));
  const [department, setDepartment] = useQueryState('department', { shallow: true });
  const [yearValue, setYear] = useQueryState('year', parseAsInteger.withOptions({ shallow: true }));
  const [view, setView] = useState<View>('revenue');
  const [departmentMetric, setDepartmentMetric] = useState<DepartmentMetric>('count');
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const year = yearValue === parsed?.year ? yearValue : (parsed?.year ?? 2026);
  const validMonth = month !== null && month >= 1 && month <= 12 ? month : null;
  const departments = useMemo(
    () =>
      parsed
        ? [...new Set(parsed.activities.map((a) => a.department))].toSorted((a, b) =>
            a.localeCompare(b, 'zh-CN')
          )
        : [],
    [parsed]
  );
  const stats = useMemo(
    () => (parsed ? aggregateActivities(parsed, { year, month: validMonth, department }) : null),
    [parsed, year, validMonth, department]
  );
  const sync = useMutation({
    ...activityMutations.sync(),
    onSuccess: (result) =>
      toast.success(
        result.unchanged
          ? '同步成功，源表数据未变化'
          : `同步成功，读取 ${result.activityCount} 条活动明细`
      ),
    onError: (error) => toast.error(error.message),
    onSettled: () => query.invalidateQueries({ queryKey: activityQueries.all() })
  });
  const filters = (
    <div className='flex flex-wrap items-center gap-2'>
      <FilterSelect
        label='年度'
        value={String(year)}
        onChange={(v) => void setYear(Number(v))}
        options={[{ value: String(parsed?.year ?? 2026), label: `${parsed?.year ?? 2026} 年` }]}
        className='w-25'
      />
      <FilterSelect
        label='月份'
        value={String(validMonth ?? 'all')}
        onChange={(v) => void setMonth(v === 'all' ? null : Number(v))}
        options={[
          { value: 'all', label: '全年 / 全部月份' },
          ...Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}月` }))
        ]}
        className='w-36'
      />
      <FilterSelect
        label='科室'
        value={department ?? 'all'}
        onChange={(v) => void setDepartment(v === 'all' ? null : v)}
        options={[
          { value: 'all', label: '全部科室' },
          ...departments.map((d) => ({ value: d, label: d }))
        ]}
        className='w-36'
      />
      <Button
        variant='outline'
        size='sm'
        onClick={() => setDrawer({ kind: 'summary' })}
        disabled={!parsed}
      >
        口径与目标
      </Button>
      {data.canSync && (
        <Button
          size='sm'
          disabled={sync.isPending || data.sync.running}
          onClick={() => sync.mutate()}
        >
          <Icons.spinner
            className={cn('size-3.5', !(sync.isPending || data.sync.running) && 'hidden')}
          />
          {sync.isPending || data.sync.running ? '正在同步' : '手动同步'}
        </Button>
      )}
    </div>
  );
  const records = (title: string, items: ActivityRecord[]) =>
    setDrawer({ kind: 'records', title, records: items });
  const infoLabel = data.sync.lastError
    ? '同步异常 · 显示上次成功数据'
    : data.sync.running
      ? '同步中'
      : data.syncedAt
        ? '实时源表已接入'
        : '待接入';
  /* Sync state is a status, not a theme colour: only a healthy source is a
     success, anything unfinished or not yet connected is a warning, a failed
     sync is an error. */
  const syncTone = data.sync.lastError
    ? visuals.statusError
    : data.sync.running || !data.syncedAt
      ? visuals.statusWarning
      : visuals.statusSuccess;
  const sheetWidth =
    drawer?.kind === 'record'
      ? 'var(--dashboard-sheet-width-md)'
      : 'var(--dashboard-sheet-width-lg)';
  return (
    <div className={cn(styles.page, visuals.frame)} data-testid='activity-dashboard'>
      <PageContainer
        pageTitle='活动数据'
        pageDescription='品牌内容共享 / 26活动 · 经营分析'
        pageHeaderAction={filters}
      >
        <div className={styles.cockpit}>
          <div className={styles.status}>
            <div className='flex flex-wrap items-center gap-2'>
              <Badge variant='outline' className={syncTone}>
                {infoLabel}
              </Badge>
              <span>
                最后同步：
                {data.syncedAt
                  ? new Date(data.syncedAt).toLocaleString('zh-CN', { hour12: false })
                  : '尚未成功同步'}
              </span>
              <span>每 {data.sync.intervalMinutes} 分钟自动同步</span>
              {(month !== null || department !== null) && (
                <Button
                  variant='link'
                  size='sm'
                  className='h-auto p-0 text-xs'
                  onClick={() => {
                    void setMonth(null);
                    void setDepartment(null);
                  }}
                >
                  重置筛选
                </Button>
              )}
            </div>
            <button
              className={cn(
                'hover:text-foreground flex items-center gap-1 text-xs',
                parsed?.issues.length ? visuals.statusWarning : ''
              )}
              onClick={() => setDrawer({ kind: 'quality' })}
            >
              <Icons.info className='size-3.5' />
              {parsed ? `${parsed.issues.length} 条核对提示` : '查看接入状态'}
            </button>
          </div>
          {stats && parsed ? (
            <>
              <div className={styles.kpiRow}>
                <MetricCard
                  className={styles.col3}
                  label='活动场次'
                  value={
                    stats.count ? (
                      <>
                        {number(stats.count)}
                        <span className='text-muted-foreground ml-1 text-xs font-normal'>场</span>
                      </>
                    ) : (
                      '暂无明细'
                    )
                  }
                  note={
                    department
                      ? '科室未分配独立目标'
                      : `目标 ${number(stats.countTarget)} 场 · 完成率 ${(stats.count ? completion(stats.count, stats.countTarget) : null) ?? '暂无明细'}`
                  }
                  hint={
                    <InfoHint label='活动场次口径'>
                      当前筛选范围内的活动明细条数。目标取年度目标，筛选月份时取该月目标；科室不分配独立目标。
                    </InfoHint>
                  }
                  icon={Icons.calendar}
                  actionLabel='查看活动场次明细'
                  onClick={() => records('活动明细', stats.activities)}
                />
                <MetricCard
                  className={styles.col3}
                  label='活动总业绩'
                  value={money(stats.revenue.value)}
                  note={
                    department
                      ? '科室未分配独立业绩目标'
                      : `目标 ${money(stats.revenueTarget)} · 完成率 ${completion(stats.revenue.value, stats.revenueTarget) ?? '待确认'}`
                  }
                  hint={
                    <InfoHint label='活动总业绩口径'>
                      明细中非空业绩之和，单位为元，主界面按万元展示；缺失不当作
                      0。业绩目标单位经确认为万元。
                    </InfoHint>
                  }
                  icon={Icons.trendingUp}
                  actionLabel='查看活动业绩明细'
                  onClick={() => records('活动业绩明细', stats.ranking)}
                />
                <MetricCard
                  className={styles.col3}
                  label='活动总预算'
                  value={money(stats.budget.value)}
                  note={`已填 ${stats.budget.known} 场${stats.budget.missing ? ` · ${stats.budget.missing} 场预算缺失` : ' · 预算不等同实际支出'}`}
                  hint={
                    <InfoHint label='活动总预算口径'>
                      只汇总已填写的预算，缺失的 {stats.budget.missing} 场不当作
                      0；预算是计划金额，不等同实际支出。
                    </InfoHint>
                  }
                  icon={Icons.product}
                  actionLabel='查看活动预算明细'
                  onClick={() => records('活动预算明细', stats.activities)}
                />
                <MetricCard
                  className={styles.col3}
                  label='活动转化'
                  value={number(stats.conversion.value)}
                  note={`参与字段合计 ${number(stats.participation.value)} · 不等同实际到场`}
                  hint={
                    <InfoHint label='活动转化口径'>
                      转化为独立源字段求和，没有转化率分母；参与字段可能包含曝光、触达等口径，不默认解释为到场人数。
                    </InfoHint>
                  }
                  icon={Icons.teams}
                  actionLabel='查看活动转化明细'
                  onClick={() => records('活动转化明细', stats.activities)}
                />
              </div>
              <div className={styles.row}>
                <ChartCard
                  className={styles.col7}
                  title='年度月度趋势'
                  description={`${year} 年 · ${department ?? '全部科室'} · 点击月份查看明细`}
                  actions={
                    <div className='flex flex-wrap items-center gap-3'>
                      <div className='text-muted-foreground flex items-center gap-3 text-[11px]'>
                        <span className='flex items-center gap-1'>
                          <span className='bg-chart-1 h-1.5 w-4 rounded-full' />
                          明细实际
                        </span>
                        {(view === 'revenue' || view === 'count') && !department && (
                          <span className='flex items-center gap-1'>
                            <span className='border-chart-3 w-4 border-t-2 border-dashed' />
                            表内目标
                          </span>
                        )}
                      </div>
                      <Tabs value={view} onValueChange={(v) => setView(v as View)}>
                        <TabsList aria-label='趋势指标'>
                          {(Object.keys(viewNames) as View[]).map((v) => (
                            <TabsTrigger key={v} value={v} className='px-2.5 text-xs'>
                              {viewNames[v].replace('活动', '')}
                            </TabsTrigger>
                          ))}
                        </TabsList>
                      </Tabs>
                    </div>
                  }
                >
                  {stats.activities.length ? (
                    <div className={styles.chartArea}>
                      <ChartContainer
                        className={styles.chart}
                        config={{
                          actual: { label: viewNames[view], color: 'var(--chart-1)' },
                          target: { label: '表内目标', color: 'var(--chart-3)' }
                        }}
                      >
                        <AreaChart
                          accessibilityLayer
                          data={stats.trend.map((p) => ({
                            ...p,
                            actual: p[view],
                            target: p[`${view}Target`]
                          }))}
                          margin={{ top: 12, left: 5, right: 14, bottom: 0 }}
                          onClick={(state) => {
                            const point =
                              stats.trend.find((p) => p.name === state.activeLabel) ??
                              stats.trend[Number(state.activeIndex)];
                            if (point)
                              records(
                                `${point.name}活动明细`,
                                stats.activities.filter((a) => a.month === point.month)
                              );
                          }}
                        >
                          <defs>
                            <linearGradient id='activity-trend-fill' x1='0' y1='0' x2='0' y2='1'>
                              <stop offset='0%' stopColor='var(--chart-1)' stopOpacity={0.28} />
                              <stop offset='100%' stopColor='var(--chart-1)' stopOpacity={0.01} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid vertical={false} strokeDasharray='4 4' />
                          <XAxis
                            dataKey='name'
                            tickLine={false}
                            axisLine={false}
                            tickMargin={8}
                            interval={0}
                            height={28}
                          />
                          <YAxis
                            tickLine={false}
                            axisLine={false}
                            tickFormatter={compactTick}
                            width={58}
                          />
                          <ChartTooltip
                            content={
                              <ChartTooltipContent
                                formatter={(value, name) => [
                                  view === 'budget' || view === 'revenue'
                                    ? exactMoney(Number(value))
                                    : number(Number(value)),
                                  name === 'target' || name === '表内目标' ? '表内目标' : '明细实际'
                                ]}
                              />
                            }
                          />
                          <Area
                            dataKey='actual'
                            name='明细实际'
                            type='monotone'
                            stroke='var(--chart-1)'
                            fill='url(#activity-trend-fill)'
                            strokeWidth={2.5}
                            dot={
                              <ActivityTrendDot
                                onMonth={(month) =>
                                  records(
                                    `${month}月活动明细`,
                                    stats.activities.filter((a) => a.month === month)
                                  )
                                }
                              />
                            }
                            activeDot={{ r: 5 }}
                            connectNulls={false}
                            isAnimationActive={false}
                          />
                          {(view === 'revenue' || view === 'count') && !department && (
                            <Area
                              dataKey='target'
                              name='表内目标'
                              type='monotone'
                              stroke='var(--chart-3)'
                              strokeWidth={1.8}
                              strokeDasharray='5 5'
                              fillOpacity={0}
                              dot={false}
                              connectNulls={false}
                              isAnimationActive={false}
                            />
                          )}
                        </AreaChart>
                      </ChartContainer>
                    </div>
                  ) : (
                    <Missing>筛选范围内暂无活动明细；未把缺失数据补为 0。</Missing>
                  )}
                </ChartCard>
                <AnnualTargets
                  className={styles.col5}
                  parsed={parsed}
                  stats={stats}
                  month={validMonth}
                  department={department}
                  onOpenSummary={() => setDrawer({ kind: 'summary' })}
                />
              </div>
              <div className={styles.row}>
                <DepartmentContribution
                  className={styles.col7}
                  stats={stats}
                  metric={departmentMetric}
                  onMetricChange={setDepartmentMetric}
                  onSelect={(name) =>
                    records(
                      `${name}活动明细`,
                      stats.activities.filter((a) => a.department === name)
                    )
                  }
                  onOpenAll={() => setDrawer({ kind: 'departments' })}
                />
                <ChartCard
                  className={styles.col5}
                  title='活动业绩排行'
                  description='按业绩降序 · 点击查看完整详情'
                  actions={
                    <DetailEntry onClick={() => records('全部活动业绩排行', stats.ranking)}>
                      全部 {stats.ranking.length} 场
                      <Icons.chevronRight className='inline size-3' />
                    </DetailEntry>
                  }
                >
                  <div className={styles.scroll}>
                    {stats.ranking.slice(0, 5).map((a, i) => (
                      <button
                        key={a.id}
                        className={cn(styles.rank, 'group')}
                        onClick={() => setDrawer({ kind: 'record', record: a })}
                      >
                        <span className={styles.rankNumber}>{i + 1}</span>
                        <span className='truncate text-xs font-medium' title={a.theme}>
                          {a.theme}
                        </span>
                        <span
                          className={cn(
                            styles.rankMeta,
                            'text-muted-foreground group-hover:text-accent-foreground text-[10px]'
                          )}
                        >
                          {a.department} · {a.month ? `${a.month}月` : '月份待补'}
                        </span>
                        <span className='shrink-0 text-xs font-semibold tabular-nums'>
                          {money(a.revenue)}
                        </span>
                      </button>
                    ))}
                    {!stats.ranking.length && <Missing>暂无排行数据</Missing>}
                  </div>
                </ChartCard>
              </div>
              <div className={styles.foot}>
                <span>
                  卡片与图表采用活动明细口径；月度汇总另存核对。预算≠支出，参与≠实际到场。
                </span>
                <span>
                  {data.verification
                    ? `${parsed.sourceRange} · ${data.verification.formulaCells} 个公式结果 · 只读同步`
                    : '数据待接入'}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className={styles.kpiRow}>
                {['活动场次', '活动总业绩', '活动总预算', '活动转化'].map((label) => (
                  <MetricCard
                    key={label}
                    className={styles.col3}
                    label={label}
                    value='待接入'
                    note='尚无成功快照'
                  />
                ))}
              </div>
              <div className={styles.row}>
                <ChartCard className={styles.col7} title='年度月度趋势'>
                  <Missing>
                    {data.sync.lastError ||
                      '正在等待首次腾讯文档只读同步，请稍后刷新或由管理员手动同步。'}
                  </Missing>
                </ChartCard>
                <ChartCard className={styles.col5} title='年度目标完成情况'>
                  <Missing>未接入真实数据，不生成模拟目标。</Missing>
                </ChartCard>
              </div>
              <div className={styles.row}>
                {['科室活动贡献', '活动业绩排行'].map((title, index) => (
                  <ChartCard
                    key={title}
                    className={index === 0 ? styles.col7 : styles.col5}
                    title={title}
                  >
                    <Missing>未接入真实数据，不生成模拟记录。</Missing>
                  </ChartCard>
                ))}
              </div>
              <p className={styles.foot}>仅访问指定的26活动工作表，不修改源文档。</p>
            </>
          )}
        </div>
        <Sheet
          open={!!drawer}
          onOpenChange={(open) => {
            if (!open) setDrawer(null);
          }}
        >
          <SheetContent
            className='w-full max-w-none gap-0 p-0'
            style={{ width: sheetWidth, maxWidth: '90vw' }}
          >
            <SheetHeader className='shrink-0 border-b p-5 pr-12'>
              <SheetTitle>
                {drawer?.kind === 'record'
                  ? drawer.record.theme
                  : drawer?.kind === 'records'
                    ? drawer.title
                    : drawer?.kind === 'departments'
                      ? '科室分析详情'
                      : drawer?.kind === 'summary'
                        ? '年度目标与统计口径'
                        : '数据质量与同步状态'}
              </SheetTitle>
              <SheetDescription>源文档只读 · 原始值保留 · 不自动改写统计口径</SheetDescription>
            </SheetHeader>
            <div className='min-h-0 flex-1 overflow-auto p-5'>
              {drawer?.kind === 'record' ? (
                <RecordDetails record={drawer.record} />
              ) : drawer?.kind === 'records' ? (
                <RecordList
                  records={drawer.records}
                  onSelect={(record) => setDrawer({ kind: 'record', record })}
                />
              ) : drawer?.kind === 'departments' && stats ? (
                <DepartmentDetails
                  stats={stats}
                  onSelect={(department) =>
                    records(
                      `${department}活动明细`,
                      stats.activities.filter((a) => a.department === department)
                    )
                  }
                />
              ) : drawer?.kind === 'summary' && parsed ? (
                <SummaryDetails parsed={parsed} />
              ) : drawer?.kind === 'quality' ? (
                <QualityDetails parsed={parsed} data={data} />
              ) : null}
            </div>
          </SheetContent>
        </Sheet>
      </PageContainer>
    </div>
  );
}

function AnnualTargets({
  className,
  parsed,
  stats,
  month,
  department,
  onOpenSummary
}: {
  className?: string;
  parsed: ParsedActivities;
  stats: ReturnType<typeof aggregateActivities>;
  month: number | null;
  department: string | null;
  onOpenSummary: () => void;
}) {
  const scope = department
    ? '科室未分配独立目标，不计算完成率'
    : month
      ? `${month}月目标 · 全部科室`
      : '年度目标 · 全部科室';
  const rows = [
    {
      key: 'count',
      label: '活动场次',
      actual: stats.count,
      target: stats.countTarget,
      format: (n: number | null) => (n === null ? '未获取' : `${number(n)} 场`)
    },
    {
      key: 'revenue',
      label: '活动业绩',
      actual: stats.revenue.value,
      target: stats.revenueTarget,
      format: (n: number | null) => (n === null ? '未获取' : money(n))
    }
  ];
  const others = parsed.annual.filter((g) => g.metric === 'original' || g.metric === 'exposure');
  return (
    <ChartCard
      className={className}
      title='年度目标完成情况'
      description={scope}
      actions={
        <DetailEntry onClick={onOpenSummary}>
          查看口径与目标
          <Icons.chevronRight className='inline size-3' />
        </DetailEntry>
      }
    >
      <div className={styles.targets}>
        {rows.map((row) => {
          const rate = completion(row.actual, row.target);
          const ratio =
            row.actual !== null && row.target !== null && row.target > 0
              ? row.actual / row.target
              : null;
          return (
            <div key={row.key} className={styles.targetRow}>
              <div className='flex items-baseline justify-between gap-2'>
                <span className='text-xs font-medium'>{row.label}</span>
                <span className='text-muted-foreground text-[11px] tabular-nums'>
                  实际 {row.format(row.actual)} · 目标 {row.format(row.target)}
                </span>
              </div>
              <div className='flex items-center gap-2'>
                <span className={styles.progress}>
                  <span
                    className={styles.progressBar}
                    style={{
                      width: `${ratio === null ? 0 : Math.min(100, Math.max(0, ratio * 100))}%`
                    }}
                  />
                </span>
                <span className='w-14 shrink-0 text-right text-xs font-semibold tabular-nums'>
                  {rate ?? (department ? '无目标' : '待确认')}
                </span>
              </div>
            </div>
          );
        })}
        {department && <p className='text-muted-foreground text-[11px]'>科室未分配独立目标</p>}
        <div className={styles.otherTargets}>
          {others.map((g) => (
            <div key={g.metric} className={styles.otherTarget}>
              <span className='text-muted-foreground text-[11px]'>{g.label}</span>
              <span className='text-xs font-semibold tabular-nums'>
                {number(g.target)} {g.unit}
              </span>
              <span className='text-muted-foreground text-[10px]'>未获取年度实际值</span>
            </div>
          ))}
        </div>
        <p className='text-muted-foreground text-[10px]'>
          原创与媒体曝光只有全院年度目标，不随筛选变化，也不计算完成率；月度原值见「口径与目标」。
        </p>
      </div>
    </ChartCard>
  );
}

function DepartmentContribution({
  className,
  stats,
  metric,
  onMetricChange,
  onSelect,
  onOpenAll
}: {
  className?: string;
  stats: ReturnType<typeof aggregateActivities>;
  metric: DepartmentMetric;
  onMetricChange: (metric: DepartmentMetric) => void;
  onSelect: (department: string) => void;
  onOpenAll: () => void;
}) {
  const rows = useMemo(() => {
    const valid = stats.departments.filter((d) => departmentValue(d, metric) !== null);
    return [...valid]
      .toSorted(
        (a, b) =>
          (departmentValue(b, metric) ?? 0) - (departmentValue(a, metric) ?? 0) ||
          a.name.localeCompare(b.name, 'zh-CN')
      )
      .slice(0, 6);
  }, [stats.departments, metric]);
  const max = rows.length ? Math.max(...rows.map((d) => departmentValue(d, metric) ?? 0)) : 0;
  return (
    <ChartCard
      className={className}
      title='科室活动贡献'
      description={`按${departmentMetricNames[metric]}排序 · 前 ${rows.length} 个有效科室 · 点击查看科室活动`}
      actions={
        <div className='flex flex-wrap items-center gap-3'>
          <Tabs value={metric} onValueChange={(v) => onMetricChange(v as DepartmentMetric)}>
            <TabsList aria-label='科室指标'>
              {(Object.keys(departmentMetricNames) as DepartmentMetric[]).map((m) => (
                <TabsTrigger key={m} value={m} className='px-2.5 text-xs'>
                  {departmentMetricNames[m]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <DetailEntry onClick={onOpenAll}>
            全部 {stats.departments.length} 科室
            <Icons.chevronRight className='inline size-3' />
          </DetailEntry>
        </div>
      }
    >
      {rows.length ? (
        <div className={styles.departmentList}>
          {rows.map((d) => {
            const value = departmentValue(d, metric) ?? 0;
            return (
              <Tooltip key={d.name}>
                <TooltipTrigger
                  className={cn(styles.departmentRow, 'group')}
                  onClick={() => onSelect(d.name)}
                  aria-label={`查看${d.name}活动明细`}
                >
                  <span className={styles.departmentName}>{d.name}</span>
                  <span className={styles.departmentTrack}>
                    <span
                      className={styles.departmentBar}
                      style={{ width: `${max > 0 ? (value / max) * 100 : 0}%` }}
                    />
                  </span>
                  <span className={styles.departmentValue}>{departmentValueText(d, metric)}</span>
                </TooltipTrigger>
                <TooltipContent className='max-w-72'>
                  <p className='font-medium'>{d.name}</p>
                  <p className='tabular-nums'>
                    场次 {d.count} 场 · 业绩 {money(d.revenue)} · 预算 {money(d.budget)} · 转化{' '}
                    {number(d.conversion)}
                  </p>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      ) : (
        <Missing>当前指标下暂无有效科室数据；缺失不当作 0。</Missing>
      )}
    </ChartCard>
  );
}

function RecordDetails({ record: a }: { record: ActivityRecord }) {
  return (
    <div className='space-y-5'>
      <div className='flex flex-wrap gap-2'>
        <Badge variant='outline'>{a.month ? `${a.month}月` : '月份缺失'}</Badge>
        <Badge variant='outline'>{a.department}</Badge>
        <Badge variant='secondary'>源表第 {a.row} 行</Badge>
      </div>
      <div className='space-y-1 text-sm'>
        <p>日期：{a.dateLabel}</p>
        <p className='text-muted-foreground text-xs'>
          原始日期：{String(a.dateRaw ?? '未填写')} · 月份依据：
          {a.monthBasis === 'source' ? '源表月份' : a.monthBasis === 'date' ? '从日期推导' : '缺失'}
        </p>
        {a.departmentRaw !== a.department && (
          <p className='text-muted-foreground text-xs'>原始科室：{a.departmentRaw ?? '未填写'}</p>
        )}
      </div>
      <div className={styles.detailGrid}>
        {[
          ['活动预算', exactMoney(a.budget)],
          ['活动业绩', exactMoney(a.revenue)],
          ['参与（源字段）', number(a.participation)],
          ['转化（源字段）', number(a.conversion)]
        ].map(([k, v]) => (
          <div key={k}>
            <p className='text-muted-foreground text-xs'>{k}</p>
            <p className='mt-1 text-xl font-semibold tabular-nums'>{v}</p>
          </div>
        ))}
      </div>
      {Object.keys(a.formulas).length > 0 && (
        <div className='rounded-lg border p-3 text-xs'>
          <p className='mb-2 font-medium'>源公式（显示值采用腾讯文档计算结果）</p>
          {Object.entries(a.formulas).map(([key, value]) => (
            <p key={key} className='font-mono break-all'>
              {key}：{value}
            </p>
          ))}
        </div>
      )}
      {a.issues.length > 0 && (
        <div className='bg-muted rounded-lg p-3 text-xs'>
          <p className='mb-2 font-medium'>核对提示</p>
          <ul className='list-inside list-disc space-y-1'>
            {a.issues.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      )}
      <p className='text-muted-foreground text-xs'>
        预算不是实际支出；参与字段可能包含曝光、触达等口径，不默认解释为到场人数。上述数字按源表保存，不做口径修正。
      </p>
    </div>
  );
}
function RecordList({
  records,
  onSelect
}: {
  records: ActivityRecord[];
  onSelect: (r: ActivityRecord) => void;
}) {
  const [search, setSearch] = useState('');
  const visible = records.filter((r) => `${r.theme} ${r.department}`.includes(search));
  return (
    <div className='space-y-4'>
      <Input
        aria-label='搜索活动明细'
        placeholder='搜索主题或科室'
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <p className='text-muted-foreground text-xs'>
        共 {visible.length} 场 · 预算 {exactMoney(sumKnown(visible, 'budget').value)} · 业绩{' '}
        {exactMoney(sumKnown(visible, 'revenue').value)}
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>月份 / 科室</TableHead>
            <TableHead>活动主题</TableHead>
            <TableHead>预算</TableHead>
            <TableHead>业绩</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((a) => (
            <TableRow key={a.id} className='cursor-pointer' onClick={() => onSelect(a)}>
              <TableCell className='text-xs'>
                {a.month ? `${a.month}月` : '待补'}
                <p className='text-muted-foreground'>{a.department}</p>
              </TableCell>
              <TableCell>
                <button
                  className='max-w-64 text-left text-xs whitespace-normal'
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(a);
                  }}
                >
                  {a.theme}
                </button>
              </TableCell>
              <TableCell className='text-xs tabular-nums'>{money(a.budget)}</TableCell>
              <TableCell className='text-xs tabular-nums'>{money(a.revenue)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {!visible.length && <Missing>没有符合条件的活动</Missing>}
    </div>
  );
}
function SummaryDetails({ parsed }: { parsed: ParsedActivities }) {
  const stats = aggregateActivities(parsed, { year: parsed.year, month: null, department: null });
  return (
    <div className='space-y-5'>
      <div>
        <h3 className='mb-3 font-medium'>年度目标</h3>
        <div className={styles.detailGrid}>
          {parsed.annual.map((g) => (
            <div key={g.metric}>
              <p className='text-muted-foreground text-xs'>{g.label}</p>
              <p className='mt-1 text-xl font-semibold'>
                {g.metric === 'revenue' ? money(g.target) : number(g.target)}
              </p>
              <p className='text-muted-foreground mt-1 text-[10px]'>
                源单元格 {g.cell}：{number(typeof g.raw === 'number' ? g.raw : Number(g.raw))}{' '}
                {g.unit}
              </p>
            </div>
          ))}
        </div>
      </div>
      <p className='bg-muted rounded-lg p-3 text-xs leading-relaxed'>
        经确认，业绩目标单位为万元，实际业绩和预算为元。月度单元格按「目标，实际」解析，缺少分隔符时标记待确认。卡片和分析使用活动明细；下面的月度汇总独立保留。联合科室作为一个组合科室统计，避免重复计数。
      </p>
      <h3 className='font-medium'>月度汇总与活动明细核对</h3>
      <Table>
        <TableHeader>
          <TableRow>
            {['月份', '汇总场次', '明细场次', '汇总业绩', '明细业绩'].map((h) => (
              <TableHead key={h}>{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {stats.comparison.map((m) => (
            <TableRow key={m.month}>
              <TableCell>{m.month}月</TableCell>
              <TableCell>{number(m.summaryCount)}</TableCell>
              <TableCell>
                {number(m.detailCount)}
                {m.countDifference !== null && m.countDifference !== 0 && (
                  <Badge className='ml-1' variant='secondary'>
                    差 {m.countDifference}
                  </Badge>
                )}
              </TableCell>
              <TableCell>{money(m.summaryRevenue)}</TableCell>
              <TableCell>
                {money(m.detailRevenue)}
                {m.revenueDifference !== null && m.revenueDifference !== 0 && (
                  <p className='text-muted-foreground text-[10px]'>
                    差 {exactMoney(m.revenueDifference)}
                  </p>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <h3 className='font-medium'>月度指标原值（全部保留）</h3>
      <Table>
        <TableHeader>
          <TableRow>
            {['月份 / 指标', '目标原值', '实际原值', '源单元格'].map((h) => (
              <TableHead key={h}>{h}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {parsed.monthly.map((m) => (
            <TableRow key={m.cell}>
              <TableCell className='text-xs'>
                {m.month}月 · {m.label}
              </TableCell>
              <TableCell>{m.targetRaw ?? '缺失'}</TableCell>
              <TableCell>
                {m.actualRaw ?? '缺失'}
                {m.status === 'ambiguous' && (
                  <p className='text-status-error text-xs'>待确认：原值 {m.raw}</p>
                )}
              </TableCell>
              <TableCell>{m.cell}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
function QualityDetails({
  parsed,
  data
}: {
  parsed: ParsedActivities | null;
  data: ActivityDashboardData;
}) {
  return (
    <div className='space-y-5'>
      <div className='rounded-lg border p-4 text-sm'>
        <p>来源：品牌内容共享 → 26活动</p>
        <p>接入范围：{parsed?.sourceRange ?? '待接入'}</p>
        <p>
          下次计划同步：
          {data.sync.nextSyncAt
            ? new Date(data.sync.nextSyncAt).toLocaleString('zh-CN')
            : '等待启动'}
        </p>
        <p>Token 状态：{data.sync.configured ? '服务端已配置' : '服务端未配置'}</p>
        <p>最近异常：{data.sync.lastError ?? '无'}</p>
        {data.verification && (
          <p className='mt-2 text-xs'>
            读取 {data.verification.requestedCells} 个位置，返回 {data.verification.returnedCells}{' '}
            个有值单元格，{data.verification.emptyCells} 个空位置，{data.verification.formulaCells}{' '}
            个公式结果。
          </p>
        )}
      </div>
      <p className='text-muted-foreground text-xs'>
        科室别名映射：屈光活动→屈光；视光活动、视光科→视光；干眼活动→干眼；人事→人事部。原始科室始终可查看；党支部、工会、党工会、会员等不同名称不擅自合并。
      </p>
      {parsed?.issues.map((issue, i) => (
        <div key={`${issue.cell}-${i}`} className='rounded-lg border p-3 text-xs'>
          <p className='font-medium'>
            {issue.cell} · {issue.message}
          </p>
          <p className='text-muted-foreground mt-1'>
            原值：{issue.raw === null ? '未填写' : String(issue.raw)}
          </p>
        </div>
      ))}
    </div>
  );
}

function DepartmentDetails({
  stats,
  onSelect
}: {
  stats: ReturnType<typeof aggregateActivities>;
  onSelect: (department: string) => void;
}) {
  return (
    <div className='space-y-5'>
      <p className='text-muted-foreground text-xs'>
        当前筛选范围内全部 {stats.departments.length}{' '}
        个科室。金额单位：元；空预算不当作零，不重复拆分联合科室。点击名称查看活动。
      </p>
      <div>
        <h3 className='mb-2 font-medium'>科室场次占比分布</h3>
        <div className={styles.shareLayout}>
          <ChartContainer className={styles.drawerChart} config={{ count: { label: '场次' } }}>
            <PieChart accessibilityLayer>
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={(value, name) => [`${number(Number(value))} 场`, String(name)]}
                  />
                }
              />
              <Pie
                data={stats.departments.map((d, i) => ({ ...d, fill: colors[i % 5] }))}
                dataKey='count'
                nameKey='name'
                cx='50%'
                cy='50%'
                innerRadius='62%'
                outerRadius='88%'
                paddingAngle={3}
                stroke='var(--card)'
                strokeWidth={2}
                isAnimationActive={false}
                onClick={(d) => onSelect(String(d.name))}
              />
            </PieChart>
          </ChartContainer>
          <div className={styles.shareLegend}>
            {stats.departments.map((d, i) => (
              <button key={d.name} onClick={() => onSelect(d.name)}>
                <span
                  className='size-2 shrink-0 rounded-full'
                  style={{ background: colors[i % 5] }}
                />
                <span className='min-w-0 flex-1'>{d.name}</span>
                <span className='font-medium tabular-nums'>{d.count}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div data-department-chart-section>
        <h3 className='mb-2 font-medium'>科室预算与业绩完整对比</h3>
        <ChartContainer
          className={styles.drawerChart}
          config={{
            budget: { label: '预算', color: 'var(--chart-2)' },
            revenue: { label: '业绩', color: 'var(--chart-1)' }
          }}
        >
          <BarChart
            accessibilityLayer
            data={stats.departments}
            barGap={1}
            barCategoryGap='15%'
            margin={{ top: 12, right: 5, left: 0, bottom: 0 }}
            onClick={(s) => {
              if (s.activeLabel) onSelect(String(s.activeLabel));
            }}
          >
            <CartesianGrid vertical={false} strokeDasharray='4 4' />
            <XAxis
              dataKey='name'
              tickLine={false}
              axisLine={false}
              interval={0}
              tick={<DepartmentAxisTick />}
              tickMargin={6}
              height={Math.max(
                72,
                ...stats.departments.map(
                  (d) => Array.from(d.name.replace(/\s/g, '')).length * 11 + 18
                )
              )}
            />
            <YAxis width={48} tickLine={false} axisLine={false} tickFormatter={compactTick} />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  formatter={(value, name) => [
                    exactMoney(Number(value)),
                    name === 'budget' ? '预算' : '业绩'
                  ]}
                />
              }
            />
            <Bar
              dataKey='budget'
              onClick={(_, index) => {
                const d = stats.departments[index];
                if (d) onSelect(d.name);
              }}
              fill='var(--chart-2)'
              radius={[3, 3, 0, 0]}
              maxBarSize={16}
              isAnimationActive={false}
            />
            <Bar
              dataKey='revenue'
              onClick={(_, index) => {
                const d = stats.departments[index];
                if (d) onSelect(d.name);
              }}
              fill='var(--chart-1)'
              radius={[3, 3, 0, 0]}
              maxBarSize={16}
              isAnimationActive={false}
            />
          </BarChart>
        </ChartContainer>
      </div>
      <div>
        <h3 className='mb-2 font-medium'>全部科室明细</h3>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>科室</TableHead>
              <TableHead>场次</TableHead>
              <TableHead>已填预算</TableHead>
              <TableHead>业绩</TableHead>
              <TableHead>转化</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {stats.departments.map((d) => (
              <TableRow key={d.name}>
                <TableCell>
                  <button onClick={() => onSelect(d.name)}>{d.name}</button>
                </TableCell>
                <TableCell>{d.count}</TableCell>
                <TableCell>{exactMoney(d.budget)}</TableCell>
                <TableCell>{exactMoney(d.revenue)}</TableCell>
                <TableCell>{number(d.conversion)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function ActivityTrendDot({
  cx,
  cy,
  payload,
  onMonth
}: {
  cx?: number;
  cy?: number;
  payload?: { month: number };
  onMonth: (month: number) => void;
}) {
  if (cx === undefined || cy === undefined || !payload) return null;
  return (
    <circle
      className='cursor-pointer'
      cx={cx}
      cy={cy}
      r={3}
      fill='var(--chart-1)'
      role='button'
      tabIndex={0}
      aria-label={`查看${payload.month}月活动明细`}
      onClick={(event) => {
        event.stopPropagation();
        onMonth(payload.month);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onMonth(payload.month);
        }
      }}
    />
  );
}
