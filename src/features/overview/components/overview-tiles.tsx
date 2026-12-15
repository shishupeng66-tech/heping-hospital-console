'use client';

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { useOverview } from './overview-context';
import { money, count } from '../api/types';

import {
  ActivityFeed,
  ChannelBars,
  Delta,
  GoalRing,
  IconChip,
  kpis,
  Sparkline,
  TopProducts
} from './widgets';

// The overview tiles that render straight away. The four streamed ones (revenue, weekly
// visitors, devices, recent sales) live in area-graph, bar-graph, pie-graph and recent-sales.

type KpiKey = (typeof kpis)[number]['key'];

export function KpiTile({
  kpiKey,
  bars,
  className
}: {
  kpiKey: KpiKey;
  /** Bars fill the tile under the number instead of a small sparkline beside it */
  bars?: boolean;
  className?: string;
}) {
  const { period } = useOverview();
  const base = kpis.find((k) => k.key === kpiKey)!;
  const kpi = {
    ...base,
    delta: period.delta,
    hint: period.label,
    value:
      kpiKey === 'orders'
        ? money(period.budget)
        : count(kpiKey === 'customers' ? period.count : period.conversion),
    spark:
      kpiKey === 'orders'
        ? period.budgetSpark
        : kpiKey === 'customers'
          ? period.countSpark
          : period.conversionSpark
  };
  return (
    <Card className={cn('justify-between', className)}>
      <CardHeader>
        <CardDescription className='flex items-center gap-2'>
          <IconChip icon={kpi.icon} className='size-7' />
          <Link href='/dashboard/activities'>{kpi.label}</Link>
        </CardDescription>
        <CardAction>
          <Delta value={kpi.delta} />
        </CardAction>
      </CardHeader>
      {bars ? (
        <CardContent className='flex flex-1 flex-col gap-3'>
          <div className='flex items-baseline gap-2'>
            <span className='text-2xl font-semibold tracking-tight tabular-nums'>{kpi.value}</span>
            <span
              className='text-muted-foreground text-xs'
              title={`活动明细口径；${kpiKey === 'orders' ? `${period.budgetMissing}场预算缺失；预算不等于实际支出` : '无同期完整基准，不计算增长率'}；日周期按活动开始日期，${period.undated}条日期缺失未分摊`}
            >
              {kpi.hint}
            </span>
          </div>
          <Sparkline data={kpi.spark} type='bar' className='h-auto min-h-16 flex-1' />
        </CardContent>
      ) : (
        <CardContent className='flex items-end justify-between gap-4'>
          <div className='flex flex-col'>
            <span className='text-2xl font-semibold tracking-tight tabular-nums'>{kpi.value}</span>
            <span
              className='text-muted-foreground text-xs'
              title={`活动明细口径；${kpiKey === 'orders' ? `${period.budgetMissing}场预算缺失；预算不等于实际支出` : '无同期完整基准，不计算增长率'}；日周期按活动开始日期，${period.undated}条日期缺失未分摊`}
            >
              {kpi.hint}
            </span>
          </div>
          <Sparkline data={kpi.spark} className='h-10 w-24' />
        </CardContent>
      )}
    </Card>
  );
}

export function GoalTile() {
  const { period } = useOverview();
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Link href='/dashboard/activities'>活动业绩目标完成率</Link>
        </CardTitle>
        <CardDescription title={`${period.label}；目标与业绩同周期，不按天分摊年度目标`}>
          {period.target === null ? '未配置目标' : `目标：${money(period.target)}`} · {period.label}
        </CardDescription>
      </CardHeader>
      <CardContent className='flex items-center gap-4'>
        <GoalRing value={period.completion} className='max-w-24' />
        <p className='text-muted-foreground text-sm'>
          <span className='text-foreground font-medium'>{money(period.revenue)}</span> 已录入
          {period.completion === null ? '，暂无完成率。' : '。'}
        </p>
      </CardContent>
    </Card>
  );
}

export function ChannelsTile({ className }: { className?: string }) {
  const { period } = useOverview();
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>
          <Link href='/dashboard/activities'>各学科业绩贡献TOP5</Link>
        </CardTitle>
        <CardDescription>{period.label} · 占全部学科业绩比例</CardDescription>
      </CardHeader>
      <CardContent className='flex flex-1 flex-col justify-center'>
        <ChannelBars />
      </CardContent>
    </Card>
  );
}

export function ActivityTile() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Link href='/dashboard/reputation/xiaohongshu'>重点舆情动态</Link>
        </CardTitle>
        <CardDescription>有效未处理提醒 · 最多4条</CardDescription>
      </CardHeader>
      <CardContent className='flex flex-1 flex-col justify-center'>
        <ActivityFeed />
      </CardContent>
    </Card>
  );
}

export function TopProductsTile() {
  const { period } = useOverview();
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Link href='/dashboard/activities'>活动业绩TOP5</Link>
        </CardTitle>
        <CardDescription>{period.label} · 按活动明细业绩排序</CardDescription>
      </CardHeader>
      <CardContent>
        <TopProducts />
      </CardContent>
    </Card>
  );
}
