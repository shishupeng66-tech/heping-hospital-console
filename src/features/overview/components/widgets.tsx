'use client';

import Link from 'next/link';
import { useOverview } from './overview-context';
import { money } from '../api/types';
import type { Range } from '../api/types';
export type { Range } from '../api/types';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Pie,
  PieChart,
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  XAxis
} from 'recharts';

import { Icons } from '@/components/icons';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent
} from '@/components/ui/chart';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';

export const kpis = [
  { key: 'customers', label: '活动场次', icon: Icons.teams },
  { key: 'accounts', label: '活动转化', icon: Icons.user },
  { key: 'orders', label: '活动累计预算', icon: Icons.product }
] as const;
const deviceConfig = {
  visitors: { label: '有效回答' },
  mention: { label: '提及', color: 'var(--chart-1)' },
  notMention: { label: '未提及', color: 'var(--chart-2)' }
} satisfies ChartConfig;
const weeklyConfig = {
  positive: { label: '正面', color: 'var(--sentiment-positive)' },
  neutral: { label: '中性', color: 'var(--sentiment-neutral)' },
  negative: { label: '负面', color: 'var(--sentiment-negative)' }
} satisfies ChartConfig;
const initials = (name: string) => name.slice(0, 2);

// ---------- small pieces ----------

export function Delta({ value, className }: { value: number | null; className?: string }) {
  const up = value === null || value >= 0;
  return (
    <Badge
      variant='outline'
      className={cn('gap-1 tabular-nums', !up && 'text-destructive', className)}
    >
      {value !== null && (up ? <Icons.trendingUp /> : <Icons.trendingDown />)}
      {value === null ? '无同期基准' : `${up ? '+' : ''}${value}%`}
    </Badge>
  );
}

export function IconChip({
  icon: Icon,
  className
}: {
  icon: React.ComponentType<{ className?: string }>;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-lg',
        className
      )}
    >
      <Icon className='size-4' />
    </span>
  );
}

const sparkConfig = { v: { label: '数值', color: 'var(--chart-1)' } } satisfies ChartConfig;

export function Sparkline({
  data,
  type = 'area',
  className
}: {
  data: (number | null)[];
  type?: 'area' | 'bar';
  className?: string;
}) {
  const points = data.map((v, i) => ({ i, v }));
  const id = `spark-${data.join('-').slice(0, 24)}`;
  return (
    <ChartContainer config={sparkConfig} className={cn('aspect-auto h-10 w-full', className)}>
      {type === 'bar' ? (
        // Past periods faded, the current one in full colour: two series on one stack,
        // each zero where the other has the value
        <BarChart
          data={points.map(({ i, v }) => ({
            i,
            past: i < points.length - 1 ? v : 0,
            now: i === points.length - 1 ? v : 0
          }))}
          margin={{ top: 2, right: 0, bottom: 0, left: 0 }}
        >
          <Bar dataKey='past' stackId='v' fill='var(--color-v)' fillOpacity={0.35} radius={2} />
          <Bar dataKey='now' stackId='v' fill='var(--color-v)' radius={2} />
        </BarChart>
      ) : (
        <AreaChart data={points} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={id} x1='0' y1='0' x2='0' y2='1'>
              <stop offset='0%' stopColor='var(--color-v)' stopOpacity={0.35} />
              <stop offset='100%' stopColor='var(--color-v)' stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            dataKey='v'
            type='monotone'
            stroke='var(--color-v)'
            strokeWidth={2}
            fill={`url(#${id})`}
            isAnimationActive={false}
          />
        </AreaChart>
      )}
    </ChartContainer>
  );
}

const revenueConfig = {
  revenue: { label: '活动业绩（元）', color: 'var(--chart-1)' }
} satisfies ChartConfig;

export function RangeToggle({
  value,
  onChange,
  className
}: {
  value: Range;
  onChange: (range: Range) => void;
  className?: string;
}) {
  return (
    <ToggleGroup
      variant='outline'
      size='sm'
      spacing={0}
      value={[value]}
      onValueChange={(next) => next[0] && onChange(next[0] as Range)}
      className={className}
    >
      <ToggleGroupItem value='7d'>7 天</ToggleGroupItem>
      <ToggleGroupItem value='30d'>30 天</ToggleGroupItem>
      <ToggleGroupItem value='12m'>12 个月</ToggleGroupItem>
    </ToggleGroup>
  );
}

export function RevenueChart({
  range,
  className,
  axis = true
}: {
  range: Range;
  className?: string;
  axis?: boolean;
}) {
  const { data } = useOverview();
  return (
    <ChartContainer config={revenueConfig} className={cn('aspect-auto w-full', className)}>
      <AreaChart data={data.periods[range].trend} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
        <defs>
          <linearGradient id='lab-revenue' x1='0' y1='0' x2='0' y2='1'>
            <stop offset='0%' stopColor='var(--color-revenue)' stopOpacity={0.4} />
            <stop offset='100%' stopColor='var(--color-revenue)' stopOpacity={0} />
          </linearGradient>
        </defs>
        {axis && <CartesianGrid vertical={false} strokeDasharray='3 3' />}
        {axis && (
          <XAxis dataKey='label' tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
        )}
        <ChartTooltip cursor={false} content={<ChartTooltipContent indicator='line' />} />
        <Area
          dataKey='revenue'
          type='monotone'
          stroke='var(--color-revenue)'
          strokeWidth={2}
          fill='url(#lab-revenue)'
        />
      </AreaChart>
    </ChartContainer>
  );
}

/** Revenue headline + range toggle + chart, sharing one range state. */
export function RevenuePanel({
  chartClassName,
  size = 'default',
  axis = true
}: {
  chartClassName?: string;
  size?: 'default' | 'hero';
  axis?: boolean;
}) {
  const { range, setRange, period, data } = useOverview();
  const total = { value: money(period.revenue), delta: period.delta };
  return (
    <div className='flex flex-1 flex-col gap-4'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div className='flex flex-col gap-1'>
          <span
            className='text-muted-foreground text-sm'
            title={`${period.label} · 活动明细口径 · 金额单位元；年度按源表1—12月累计，短周期按开始日期；无记录不代表确认零发生。最后同步：${data.activitySyncedAt ?? '尚无'}。${data.unavailable.join('；')}`}
          >
            <Link href='/dashboard/activities'>活动累计业绩 · {period.label}</Link>
          </span>
          <div className='flex flex-wrap items-center gap-2'>
            <span
              className={cn(
                'font-semibold tracking-tight tabular-nums',
                size === 'hero' ? 'text-4xl md:text-5xl' : 'text-3xl'
              )}
            >
              {total.value}
            </span>
            <Delta value={total.delta} />
          </div>
        </div>
        <RangeToggle value={range} onChange={setRange} />
      </div>
      <RevenueChart range={range} className={chartClassName} axis={axis} />
    </div>
  );
}

export function GoalRing({ value, className }: { value: number | null; className?: string }) {
  return (
    <div className={cn('relative mx-auto aspect-square w-full max-w-40', className)}>
      <ChartContainer
        config={{ goal: { label: '目标', color: 'var(--chart-1)' } }}
        className='aspect-square w-full'
      >
        <RadialBarChart
          data={
            value === null
              ? []
              : [{ goal: Math.min(100, Math.max(0, value)), fill: 'var(--color-goal)' }]
          }
          innerRadius='78%'
          outerRadius='100%'
          startAngle={90}
          endAngle={-270}
        >
          <PolarAngleAxis type='number' domain={[0, 100]} tick={false} />
          <RadialBar dataKey='goal' background={{ fill: 'var(--muted)' }} cornerRadius={99} />
        </RadialBarChart>
      </ChartContainer>
      <div className='absolute inset-0 flex flex-col items-center justify-center'>
        <span className='text-2xl font-semibold tabular-nums'>
          {value === null ? '—' : `${value.toFixed(1)}%`}
        </span>
        <span className='text-muted-foreground text-xs'>目标完成度</span>
      </div>
    </div>
  );
}

export function ChannelBars() {
  const { period } = useOverview();
  const channels = period.departments.map((d) => ({
    name: d.name,
    value: d.share,
    visitors: money(d.value)
  }));
  const max = Math.max(0, ...channels.map((c) => c.value));
  return (
    <ul className='flex flex-col gap-3' style={{ minHeight: '13rem' }}>
      {!channels.length && <li className='text-muted-foreground text-sm'>该周期暂无已录入业绩</li>}
      {channels.map((c) => (
        <li key={c.name} className='flex flex-col gap-1.5'>
          <div className='flex items-center justify-between text-sm'>
            <span>
              <Link href='/dashboard/activities'>{c.name}</Link>
            </span>
            <span className='text-muted-foreground tabular-nums'>
              {c.visitors} · {c.value.toFixed(1)}%
            </span>
          </div>
          <div className='bg-muted h-1.5 overflow-hidden rounded-full'>
            <div
              className='bg-chart-1 h-full rounded-full'
              style={{ width: `${max ? (c.value / max) * 100 : 0}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function DeviceDonut({ className }: { className?: string }) {
  const { data } = useOverview();
  const total = data.geo.valid;
  const devices = total
    ? [
        { device: 'mention' as const, visitors: data.geo.mention, fill: 'var(--color-mention)' },
        {
          device: 'notMention' as const,
          visitors: data.geo.notMention,
          fill: 'var(--color-notMention)'
        }
      ]
    : [];
  return (
    <div className='flex flex-col gap-4'>
      <div className={cn('relative mx-auto aspect-square w-full max-w-44', className)}>
        <ChartContainer config={deviceConfig} className='aspect-square w-full'>
          <PieChart>
            <ChartTooltip content={<ChartTooltipContent nameKey='device' hideLabel />} />
            <Pie
              data={devices}
              dataKey='visitors'
              nameKey='device'
              innerRadius='68%'
              outerRadius='100%'
              paddingAngle={3}
              cornerRadius={6}
              stroke='none'
            />
          </PieChart>
        </ChartContainer>
        <div className='pointer-events-none absolute inset-0 flex flex-col items-center justify-center'>
          <span className='text-xl font-semibold tabular-nums'>
            {data.geo.rate === null ? '待接入' : `${data.geo.rate.toFixed(1)}%`}
          </span>
          <span className='text-muted-foreground text-xs'>正文提及率</span>
        </div>
      </div>
      <ul className='grid grid-cols-3 gap-2 text-xs'>
        {devices.map((d) => (
          <li key={deviceConfig[d.device].label} className='flex flex-col items-center gap-0.5'>
            <span className='flex items-center gap-1.5 capitalize'>
              <span
                className='size-2 rounded-full'
                style={{ background: deviceConfig[d.device].color }}
              />
              {deviceConfig[d.device].label}
            </span>
            <span className='text-muted-foreground tabular-nums'>
              {Math.round((d.visitors / total) * 100)}%
            </span>
          </li>
        ))}
        <li className='flex flex-col items-center gap-0.5'>
          <span>有效回答</span>
          <span className='text-muted-foreground tabular-nums'>
            {total ? `${total}份` : '暂无样本'}
          </span>
        </li>
      </ul>
    </div>
  );
}

export function WeeklyBars({ className }: { className?: string }) {
  const { data } = useOverview();
  const weekly = data.reputation.rows;
  const openPlatform = (index: number) => {
    if (weekly[index]) window.location.assign(`/dashboard/reputation/${weekly[index].platform}`);
  };
  return (
    <ChartContainer config={weeklyConfig} className={cn('aspect-auto w-full', className)}>
      <BarChart data={weekly} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray='3 3' />
        <XAxis dataKey='label' tickLine={false} axisLine={false} tickMargin={8} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent indicator='dashed' />} />
        <Bar
          onClick={(_, index) => openPlatform(index)}
          dataKey='positive'
          stackId='a'
          fill='var(--color-positive)'
          radius={[0, 0, 4, 4]}
        />
        <Bar
          onClick={(_, index) => openPlatform(index)}
          dataKey='neutral'
          stackId='a'
          fill='var(--color-neutral)'
        />
        <Bar
          onClick={(_, index) => openPlatform(index)}
          dataKey='negative'
          stackId='a'
          fill='var(--color-negative)'
          radius={[4, 4, 0, 0]}
        />
      </BarChart>
    </ChartContainer>
  );
}

export function SalesList({ limit = 5 }: { limit?: number }) {
  const { period } = useOverview();
  const sales = period.recent.map((a) => ({
    name: a.name,
    email: `${a.department} · ${a.date}`,
    amount: money(a.amount),
    id: a.id
  }));
  return (
    <ul className='flex flex-col gap-4' style={{ minHeight: '15.25rem' }}>
      {!sales.length && <li className='text-muted-foreground text-sm'>该周期暂无已录入活动</li>}
      {sales.slice(0, limit).map((s) => (
        <li key={s.id} className='flex items-center gap-3'>
          <Avatar className='size-9'>
            <AvatarFallback className='text-xs'>{initials(s.name)}</AvatarFallback>
          </Avatar>
          <div className='flex min-w-0 flex-1 flex-col'>
            <span className='truncate text-sm font-medium' title={s.name}>
              <Link href='/dashboard/activities'>{s.name}</Link>
            </span>
            <span className='text-muted-foreground truncate text-xs'>{s.email}</span>
          </div>
          <span className='text-sm font-medium tabular-nums'>{s.amount}</span>
        </li>
      ))}
    </ul>
  );
}

export function ActivityFeed() {
  const { data } = useOverview();
  const activity = data.reputation.alerts.map((a) => ({
    ...a,
    icon: a.type === 'positive' ? Icons.badgeCheck : Icons.warning,
    time: a.time
      ? new Intl.DateTimeFormat('zh-CN', {
          timeZone: 'Asia/Shanghai',
          month: '2-digit',
          day: '2-digit'
        }).format(new Date(a.time))
      : '时间缺失'
  }));
  return (
    <ul className='flex flex-col gap-3.5' style={{ minHeight: '9.625rem' }}>
      {!activity.length && (
        <li className='text-muted-foreground text-sm'>
          {data.unavailable.includes('口碑数据读取失败')
            ? '口碑数据读取失败'
            : '暂无有效未处理提醒'}
        </li>
      )}
      {activity.map((a) => (
        <li key={a.id} className='flex items-center gap-3'>
          <IconChip icon={a.icon} className='bg-muted text-foreground size-7' />
          <span className='min-w-0 flex-1 truncate text-sm' title={a.text}>
            <Link href={a.href}>{a.text}</Link>
          </span>
          <span className='text-muted-foreground shrink-0 text-xs'>{a.time}</span>
        </li>
      ))}
    </ul>
  );
}

export function TopProducts() {
  const { period } = useOverview();
  const topProducts = period.ranking.map((a) => ({
    name: a.name,
    sold: a.amount,
    share: a.share,
    id: a.id
  }));
  return (
    <ul
      className='flex flex-col gap-3'
      style={{ minHeight: '10.25rem', maxHeight: '10.25rem', overflowY: 'auto' }}
    >
      {!topProducts.length && (
        <li className='text-muted-foreground text-sm'>该周期暂无已录入业绩</li>
      )}
      {topProducts.map((p, i) => (
        <li key={p.id} className='flex items-center gap-3'>
          <span className='text-muted-foreground w-4 text-xs tabular-nums'>{i + 1}</span>
          <div className='flex min-w-0 flex-1 flex-col gap-1.5'>
            <div className='flex items-center justify-between gap-2 text-sm'>
              <span className='truncate' title={p.name}>
                <Link href='/dashboard/activities'>{p.name}</Link>
              </span>
              <span className='text-muted-foreground tabular-nums'>{money(p.sold)}</span>
            </div>
            <div className='bg-muted h-1.5 overflow-hidden rounded-full'>
              <div className='bg-chart-2 h-full rounded-full' style={{ width: `${p.share}%` }} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
