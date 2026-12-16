'use client';
import { useMemo, useState, type ComponentType } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  PieChart,
  Pie
} from 'recharts';
import PageContainer from '@/components/layout/page-container';
import { Card } from '@/components/ui/card';
import {
  DashboardGrid,
  DashboardPageHeader,
  ChartCard,
  DetailEntry
} from '@/components/dashboard/dashboard-primitives';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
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
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell
} from '@/components/ui/table';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { brandQueries } from '../api/queries';
import { aggregateBrand } from '../api/aggregate';
import type { TargetId, Sample, Reference, BrandDataset, PeerRow } from '../api/types';
import { SafeAnswer, Highlight } from './safe-answer';
import styles from './brand-dashboard.module.css';
import visuals from '@/components/dashboard/dashboard-visuals.module.css';

const pct = (v: number | null) => (v === null ? '暂无样本' : `${v.toFixed(1)}%`);
const statusNames: Record<string, string> = {
  solo: '单独推荐',
  listed: '并列列举',
  mention: '普通提及',
  none: '未提及',
  untested: '未测试',
  failed: '采集失败',
  non_core: '非自然推荐样本'
};
const sentimentNames: Record<string, string> = {
  positive: '正面评价',
  neutral: '中性评价',
  negative: '负面评价',
  none: '无评价',
  unknown: '待判断'
};
/* Collection status and review sentiment carry a fixed business meaning, so
   they use the global status/sentiment tokens instead of a theme colour. */
const platformStatusTone = (v: string) =>
  v === 'failed' ? visuals.statusError : v === 'untested' ? 'text-muted-foreground' : '';
const sentimentTone = (v: string) =>
  v === 'positive'
    ? styles.positive
    : v === 'negative'
      ? styles.negative
      : v === 'neutral'
        ? styles.neutral
        : '';
const dimensionNames = {
  answer: '最终回答正文',
  queries: '实际搜索关键词',
  sources: '信源标题及摘要',
  process: '思考及执行过程'
};
const seriesColors = ['var(--chart-3)', 'var(--chart-2)', 'var(--chart-5)', 'var(--chart-4)'];
type Drawer = { title: string; ids: string[]; recordId?: string; entity?: PeerRow };
function Selector({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <Select
      value={value}
      items={options}
      onValueChange={(v) => {
        if (v !== null) onChange(v);
      }}
    >
      <SelectTrigger aria-label={label}>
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
function Empty({ children }: { children: React.ReactNode }) {
  return <div className={styles.empty}>{children}</div>;
}
function Panel({
  title,
  note,
  action,
  children
}: {
  title: string;
  note?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className={visuals.panel}>
      <div className={styles.header}>
        <div>
          <h2 className={visuals.panelTitle}>{title}</h2>
          {note && <p className={styles.muted}>{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}
function Metric({
  name,
  value,
  note,
  definition,
  onClick,
  icon: Icon,
  ratio,
  children
}: {
  name: string;
  value: string;
  note: string;
  definition: string;
  onClick: () => void;
  icon: ComponentType<{ className?: string }>;
  ratio?: number | null;
  children?: React.ReactNode;
}) {
  return (
    <Card className={styles.smallMetric} data-geo-metric={name}>
      <div className={styles.smallMetricHeader}>
        <span className={styles.iconChip}>
          <Icon className='size-4' />
        </span>
        <span>{name}</span>
        <Tooltip>
          <TooltipTrigger aria-label={`指标解释：${name}`} className={styles.infoButton}>
            <Icons.info className='size-3.5' />
          </TooltipTrigger>
          <TooltipContent className='max-w-72'>{definition}</TooltipContent>
        </Tooltip>
      </div>
      <button
        type='button'
        className={styles.smallMetricValue}
        data-slot='dashboard-metric-value'
        aria-label={`查看${name}样本`}
        onClick={onClick}
      >
        {value}
      </button>
      <span className={styles.muted}>{note}</span>
      {ratio !== undefined && (
        <div className={styles.ratioTrack} aria-label={`${name} ${pct(ratio)}`}>
          <span style={{ width: `${ratio ?? 0}%` }} />
        </div>
      )}
      {children}
    </Card>
  );
}
type DetailSection =
  | 'history'
  | 'competition'
  | 'sources'
  | 'impressions'
  | 'records'
  | 'platforms'
  | 'detection'
  | 'limits';
const sectionTitles: Record<DetailSection, string> = {
  history: '历史监测详情',
  competition: '同行竞争分析',
  sources: '网络信源分析',
  impressions: '品牌印象',
  records: '监测记录',
  platforms: '各 AI 平台表现',
  detection: '检测口径与辅助线索',
  limits: '样本与统计说明'
};
function ReferenceCard({ source, keyword }: { source: Reference; keyword: string }) {
  return (
    <article className={styles.source}>
      <h4>
        {source.url ? (
          <a href={source.url} target='_blank' rel='noopener noreferrer'>
            <Highlight text={source.title} keyword={keyword} />
          </a>
        ) : (
          <Highlight text={source.title} keyword={keyword} />
        )}
      </h4>
      <p>
        <Highlight text={source.snippet ?? '摘要未返回'} keyword={keyword} />
      </p>
      <div className={styles.sourceMeta}>
        <span>{source.domain}</span>
        <span>发布时间：{source.published ?? '未返回'}</span>
        <span>引用：{source.cited === null ? '未返回' : source.cited ? '已引用' : '未引用'}</span>
        <span>
          {
            {
              article: '文章 / 网页',
              map: '地图导航',
              image: '图片资源',
              icon: '网站图标',
              other: '其他 / 未确认'
            }[source.kind]
          }
        </span>
      </div>
    </article>
  );
}
export function BrandDashboard() {
  const { data } = useSuspenseQuery(brandQueries.dashboard());
  const [target, setTarget] = useState<TargetId>('hospital');
  const [range, setRange] = useState('7');
  const [platform, setPlatform] = useState('all');
  const [today] = useState(() =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date())
  );
  const lastSampleDate =
    data.samples
      .map((s) => s.date)
      .toSorted()
      .at(-1) ?? today;
  const [customStart, setCustomStart] = useState(lastSampleDate),
    [customEnd, setCustomEnd] = useState(lastSampleDate);
  const end = range === 'custom' ? customEnd : today;
  const start =
    range === 'custom'
      ? customStart
      : new Date(new Date(`${today}T00:00:00Z`).getTime() - (Number(range) - 1) * 86400000)
          .toISOString()
          .slice(0, 10);
  const [question, setQuestion] = useState(''),
    [recordPage, setRecordPage] = useState(1),
    [peerPage, setPeerPage] = useState(1),
    [nature, setNature] = useState('all'),
    [peerSearch, setPeerSearch] = useState(''),
    [sourceOnly, setSourceOnly] = useState(true);
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [section, setSection] = useState<DetailSection | null>(null);
  const showSection = (value: DetailSection) => {
    setDrawer(null);
    setSection(value);
  };
  const [detailTab, setDetailTab] = useState('answer');
  const stats = useMemo(
    () => aggregateBrand(data, { target, start, end, platform }),
    [data, target, start, end, platform]
  );
  const brand = data.targets.find((t) => t.id === target)!;
  const platformName = (id: string) => data.platforms.find((p) => p.id === id)?.name ?? id;
  const open = (title: string, samples: Sample[]) => {
    setDetailTab('answer');
    setDrawer({ title, ids: samples.map((s) => s.id) });
  };
  const openRecord = (s: Sample) => {
    setDetailTab('answer');
    setDrawer({ title: `${platformName(s.platform)} · 监测详情`, ids: [s.id], recordId: s.id });
  };
  const openPeer = (p: PeerRow) => {
    setDetailTab('answer');
    setDrawer({ title: `${p.name} · 原文证据`, ids: p.sampleIds, entity: p });
  };
  const selected = drawer?.recordId ? data.samples.find((s) => s.id === drawer.recordId) : null;
  const records = stats.records.filter((s) => s.query.includes(question));
  const recordPages = Math.max(1, Math.ceil(records.length / 5));
  const currentRecordPage = Math.min(recordPage, recordPages);
  const peers = stats.peers.filter(
    (p) => !p.own && (nature === 'all' || p.nature === nature) && p.name.includes(peerSearch)
  );
  const peerPages = Math.max(1, Math.ceil(peers.length / 8));
  const currentPeerPage = Math.min(peerPage, peerPages);
  const shownPeers = [stats.own, ...peers.slice((currentPeerPage - 1) * 8, currentPeerPage * 8)];
  const compare = [stats.own, ...stats.peers.filter((p) => !p.own).slice(0, 5)].map((p) => ({
    ...p,
    fill: p.own ? 'var(--chart-1)' : 'var(--chart-2)'
  }));
  const voiceMain = [stats.own, ...stats.peers.filter((p) => !p.own).slice(0, 4)];
  const otherVoice = stats.totalVoice - voiceMain.reduce((n, p) => n + p.mentions, 0);
  const voice = [
    ...voiceMain.map((p, i) => ({
      name: p.name,
      value: p.mentions,
      fill: p.own ? 'var(--chart-1)' : seriesColors[(i - 1) % seriesColors.length]
    })),
    ...(otherVoice > 0
      ? [{ name: '其他同行', value: otherVoice, fill: 'var(--muted-foreground)' }]
      : [])
  ];
  const sentiments = (['positive', 'neutral', 'negative'] as const).map((key) => ({
    key,
    name: sentimentNames[key],
    value: stats.evaluated.filter((s) => s.analyses[target].sentiment === key).length,
    fill: `var(--sentiment-${key})`
  }));
  const sourceRows = stats.sources.filter(
    (s) => !sourceOnly || (s.title + (s.snippet ?? '')).includes(brand.keyword)
  );
  const keywords = stats.records.flatMap((s) =>
    s.rounds.flatMap((r) =>
      r.queries.filter((q) => q.includes(brand.keyword)).map((text) => ({ text, sample: s }))
    )
  );
  const crossSignals = data.samples.filter(
    (s) =>
      s.target !== target &&
      s.date >= start &&
      s.date <= end &&
      (platform === 'all' || s.platform === platform) &&
      ['queries', 'sources', 'process'].some(
        (key) => s.analyses[target][key as 'queries' | 'sources' | 'process'].count > 0
      )
  );
  const rankLabel = !stats.valid.length
    ? '暂无样本'
    : stats.own.rank
      ? `${stats.peers.filter((p) => p.mentions === stats.own.mentions).length > 1 ? '并列第' : '第'} ${stats.own.rank} 名`
      : '未上榜';
  const recentDate = stats.records
    .map((s) => s.date)
    .toSorted()
    .at(-1);
  const uniqueLinks = new Set(stats.sources.map((s) => s.url).filter(Boolean)).size;
  const citedCount = stats.sources.filter((s) => s.cited === true).length;
  const shareSummary = [
    { name: brand.name, value: stats.own.mentions, fill: 'var(--chart-1)' },
    {
      name: '其他对象',
      value: stats.totalVoice - stats.own.mentions,
      fill: 'var(--geo-chart-track)'
    }
  ];
  return (
    <div className={cn(styles.page, visuals.frame)} data-slot='brand-dashboard'>
      <PageContainer>
        <DashboardPageHeader
          title='品牌影响力'
          actions={<Badge variant='outline'>本地监测样本</Badge>}
        />
        <div className={styles.content}>
          <div className={styles.filters}>
            <Tabs
              value={target}
              onValueChange={(v) => {
                setTarget(v as TargetId);
                setDrawer(null);
                setSection(null);
                setRecordPage(1);
                setPeerPage(1);
              }}
            >
              <TabsList aria-label='监测对象'>
                {data.targets.map((t) => (
                  <TabsTrigger value={t.id} key={t.id}>
                    {t.name}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <Selector
              label='时间范围'
              value={range}
              onChange={setRange}
              options={[
                { value: '7', label: '最近7天' },
                { value: '30', label: '最近30天' },
                { value: '90', label: '最近90天' },
                { value: 'custom', label: '自定义时间' }
              ]}
            />
            {range === 'custom' && (
              <div className={styles.dates}>
                <Input
                  type='date'
                  aria-label='开始日期'
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                />
                <span>—</span>
                <Input
                  type='date'
                  aria-label='结束日期'
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                />
              </div>
            )}
            <Selector
              label='AI平台'
              value={platform}
              onChange={setPlatform}
              options={[
                { value: 'all', label: '全部 AI 平台' },
                ...data.platforms.map((p) => ({ value: p.id, label: p.name }))
              ]}
            />
          </div>

          <div className={styles.intro}>
            <span>
              检测关键词：<strong className='text-foreground'>{brand.keyword}</strong>
            </span>
            <span>监测问题：{brand.question}</span>
            <span>
              {start} — {end} · 有效回答 {stats.valid.length} 份
            </span>
            <span>最后监测：{recentDate ?? '当前范围暂无记录'}</span>
            <DetailEntry onClick={() => showSection('detection')}>检测口径</DetailEntry>
            <DetailEntry onClick={() => showSection('limits')}>样本说明</DetailEntry>
          </div>
          {(start > end || !start || !end) && (
            <div role='alert' className={styles.notice}>
              请选择有效的起止日期，开始日期不能晚于结束日期。
            </div>
          )}
          <DashboardGrid className={styles.bento}>
            <ChartCard
              title='自身品牌可见度趋势'
              className={styles.heroCard}
              actions={<DetailEntry onClick={() => showSection('history')}>历史详情 ›</DetailEntry>}
            >
              <div className={styles.heroHeadline}>
                <div>
                  <div className={styles.heroLabel}>
                    AI 品牌提及率{' '}
                    <Tooltip>
                      <TooltipTrigger
                        className={styles.infoButton}
                        aria-label='指标解释：AI 品牌提及率'
                      >
                        <Icons.info className='size-3.5' />
                      </TooltipTrigger>
                      <TooltipContent className='max-w-72'>
                        最终回答有效正文命中的样本数 ÷
                        当前对象相关问题的有效回答数。同一回答多次提及只算一份，搜索、信源及过程不计入。
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <button
                    type='button'
                    data-slot='dashboard-metric-value'
                    className={styles.heroValue}
                    aria-label='查看AI 品牌提及率样本'
                    onClick={() => open('提及品牌的有效回答', stats.mention)}
                  >
                    {pct(stats.mentionRate)}
                  </button>
                </div>
                <div className={styles.heroSample}>
                  <strong>
                    {stats.mention.length} / {stats.valid.length}
                  </strong>
                  <span>份相关有效回答</span>
                  <DetailEntry onClick={() => open('提及品牌的有效回答', stats.mention)}>
                    样本详情 ›
                  </DetailEntry>
                </div>
              </div>
              {stats.trend.length ? (
                <ChartContainer
                  className={styles.chart}
                  config={{
                    mention: { label: '品牌提及率', color: 'var(--chart-1)' },
                    solo: {
                      label: '单独推荐率',
                      color: 'var(--chart-2)'
                    }
                  }}
                >
                  <AreaChart data={stats.trend} margin={{ top: 16, right: 22, left: 0, bottom: 8 }}>
                    <defs>
                      <linearGradient id='brand-mention-fill' x1='0' y1='0' x2='0' y2='1'>
                        <stop offset='0%' stopColor='var(--chart-1)' stopOpacity={0.4} />
                        <stop offset='100%' stopColor='var(--chart-1)' stopOpacity={0.01} />
                      </linearGradient>
                      <linearGradient id='brand-solo-fill' x1='0' y1='0' x2='0' y2='1'>
                        <stop offset='0%' stopColor='var(--chart-2)' stopOpacity={0.2} />
                        <stop offset='100%' stopColor='var(--chart-2)' stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} strokeDasharray='3 5' />
                    <XAxis
                      dataKey='date'
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => String(v).slice(5)}
                    />
                    <YAxis
                      width={42}
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ChartTooltip
                      content={
                        <ChartTooltipContent formatter={(v, n) => [pct(Number(v)), String(n)]} />
                      }
                    />
                    <Area
                      dataKey='mention'
                      type='monotone'
                      fill='url(#brand-mention-fill)'
                      name='品牌提及率'
                      stroke='var(--chart-1)'
                      strokeWidth={3}
                      dot={{
                        r: 5,
                        stroke: 'var(--foreground)',
                        strokeWidth: 1,
                        fill: 'var(--chart-1)'
                      }}
                      activeDot={{ r: 7 }}
                      isAnimationActive={false}
                    />
                    <Area
                      dataKey='solo'
                      type='monotone'
                      fill='url(#brand-solo-fill)'
                      name='单独推荐率'
                      stroke='var(--chart-2)'
                      strokeWidth={2}
                      strokeDasharray='5 4'
                      dot={{
                        r: 4,
                        stroke: 'var(--foreground)',
                        strokeWidth: 1,
                        fill: 'var(--chart-2)'
                      }}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ChartContainer>
              ) : (
                <Empty>当前时间与平台范围内暂无有效样本</Empty>
              )}
              <div className={styles.intro}>
                <span>
                  <i className={styles.dot} style={{ background: 'var(--chart-1)' }} /> 品牌提及率
                </span>
                <span>
                  <i
                    className={styles.dot}
                    style={{
                      background: 'var(--chart-2)'
                    }}
                  />{' '}
                  单独推荐率
                </span>
                <span>{stats.trend.length === 1 ? '仅 1 个真实监测日期，不生成历史曲线' : ''}</span>
              </div>
            </ChartCard>
            <div className={styles.rightMetrics}>
              <Metric
                name='单独推荐率'
                icon={Icons.badgeCheck}
                value={pct(stats.soloRate)}
                note={`${stats.solo.length} / ${stats.valid.length} 份相关有效回答`}
                ratio={stats.soloRate}
                definition='明确独立介绍或推荐品牌的回答数 ÷ 相关有效回答数。独立介绍不等于唯一推荐，并列列举不计入；保留人工标注和原文证据。'
                onClick={() => open('单独介绍 / 推荐样本', stats.solo)}
              >
                <span className={styles.metricCaption}>独立介绍，非唯一推荐</span>
              </Metric>
              <Metric
                name='正面评价率'
                icon={Icons.chat}
                value={pct(stats.positiveRate)}
                note={`${stats.positive.length} / ${stats.evaluated.length} 份有效评价`}
                definition='正面评价样本 ÷ 正面、中性、负面有效评价样本总数。无评价、未提及和无法判断不进入分母。点击分类查看原文。'
                onClick={() => open('有效评价样本', stats.evaluated)}
              >
                <div className={styles.evaluationCompact} aria-label='自身品牌评价'>
                  {stats.evaluated.length ? (
                    <div className={styles.sentimentBar} aria-label='有效评价比例条'>
                      {sentiments
                        .filter((s) => s.value > 0)
                        .map((s) => (
                          <Tooltip key={s.key}>
                            <TooltipTrigger
                              render={
                                <button
                                  type='button'
                                  aria-label={`${s.name} ${s.value}份`}
                                  style={{ flex: s.value, background: s.fill }}
                                  onClick={() =>
                                    open(
                                      s.name,
                                      stats.evaluated.filter(
                                        (v) => v.analyses[target].sentiment === s.key
                                      )
                                    )
                                  }
                                />
                              }
                            />
                            <TooltipContent>
                              {s.name} {s.value}/{stats.evaluated.length} 份 ·{' '}
                              {pct((s.value / stats.evaluated.length) * 100)}
                            </TooltipContent>
                          </Tooltip>
                        ))}
                    </div>
                  ) : (
                    <p className={styles.muted}>暂无有效评价样本</p>
                  )}
                  <div className={styles.sentimentSummary}>
                    {sentiments.map((s) => (
                      <button
                        key={s.key}
                        className={styles[s.key]}
                        onClick={() =>
                          open(
                            s.name,
                            stats.evaluated.filter((v) => v.analyses[target].sentiment === s.key)
                          )
                        }
                      >
                        {s.name.replace('评价', '')} {s.value}
                        <small>
                          {stats.evaluated.length
                            ? pct((s.value / stats.evaluated.length) * 100)
                            : '—'}
                        </small>
                      </button>
                    ))}
                  </div>
                  <button
                    className={styles.noEvaluation}
                    onClick={() =>
                      open(
                        '无评价 / 待判断',
                        stats.valid.filter((s) => !stats.evaluated.includes(s))
                      )
                    }
                  >
                    无评价 / 待判断 {stats.noEvaluation} 份，不进入评价分母
                  </button>
                </div>
              </Metric>
            </div>
            <ChartCard
              title='行业声量份额'
              className={styles.shareCard}
              actions={<DetailEntry onClick={() => showSection('competition')}>详情 ›</DetailEntry>}
            >
              {stats.totalVoice ? (
                <div className={styles.shareLayout}>
                  <div className={styles.shareRing}>
                    <ChartContainer
                      className={styles.shareChart}
                      config={{ value: { label: '提及样本数' } }}
                    >
                      <PieChart>
                        <ChartTooltip
                          content={
                            <ChartTooltipContent
                              formatter={(v, n) => [
                                `${v} 份 · ${((Number(v) / stats.totalVoice) * 100).toFixed(1)}%`,
                                String(n)
                              ]}
                            />
                          }
                        />
                        <Pie
                          data={shareSummary}
                          dataKey='value'
                          nameKey='name'
                          innerRadius='74%'
                          outerRadius='98%'
                          cornerRadius={7}
                          paddingAngle={2}
                          stroke='var(--card)'
                          isAnimationActive={false}
                          onClick={() => showSection('competition')}
                        />
                      </PieChart>
                    </ChartContainer>
                    <div className={styles.ringCenter}>
                      <strong>{pct(stats.own.share)}</strong>
                      <span>自身份额</span>
                    </div>
                  </div>
                  <div className={styles.shareStats}>
                    <span className={styles.muted}>行业声量排名</span>
                    <button
                      type='button'
                      className={styles.rankValue}
                      aria-label='查看行业声量排名详情'
                      onClick={() => showSection('competition')}
                    >
                      {rankLabel}
                    </button>
                    <span className={styles.muted}>
                      {stats.peers.filter((p) => p.mentions > 0).length} 个已识别对象
                    </span>
                  </div>
                </div>
              ) : (
                <Empty>暂无声量样本，不能计算份额</Empty>
              )}
              <p className={styles.muted}>AI回答样本声量，非现实市场占有率</p>
            </ChartCard>
          </DashboardGrid>
          <DashboardGrid className={styles.comparisonGrid}>
            <ChartCard
              title='同行 AI 提及率对比'
              className={styles.compareCard}
              actions={
                <DetailEntry onClick={() => showSection('competition')}>完整排行榜 ›</DetailEntry>
              }
            >
              {stats.valid.length ? (
                <ol className={styles.compareList}>
                  {compare.map((p) => (
                    <li key={p.id}>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <button
                              type='button'
                              aria-label={`${p.name} · 提及率 ${pct(p.rate)} · 查看原文证据`}
                              className={cn(styles.compareRow, p.own && styles.compareOwn)}
                              onClick={() => openPeer(p)}
                            />
                          }
                        >
                          <span className={styles.compareLabel}>
                            <span>
                              {p.name}
                              {p.own && <small>（自身）</small>}
                            </span>
                            <strong>{pct(p.rate)}</strong>
                          </span>
                          <span className={styles.compareTrack}>
                            <span style={{ width: `${p.rate ?? 0}%`, background: p.fill }} />
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          {p.mentions} / {stats.valid.length} 份有效回答 ·{' '}
                          {p.rank ? `第${p.rank}名（相同提及数并列）` : '未上榜'} · 点击查看原文证据
                        </TooltipContent>
                      </Tooltip>
                    </li>
                  ))}
                </ol>
              ) : (
                <Empty>{brand.name}：待积累有效样本</Empty>
              )}
            </ChartCard>
            <ChartCard
              title='各 AI 平台表现'
              className={styles.platformCard}
              actions={<DetailEntry onClick={() => showSection('platforms')}>详情 ›</DetailEntry>}
            >
              <div className={styles.platforms}>
                {stats.platformStates.map((p) => (
                  <button
                    key={p.id}
                    className={styles.platform}
                    title={p.samples ? `${p.samples} 份相关问题样本` : '本筛选范围无相关问题样本'}
                    disabled={!p.sampleIds.length}
                    onClick={() =>
                      open(
                        `${p.name} · 监测样本`,
                        stats.records.filter((s) => s.platform === p.id)
                      )
                    }
                  >
                    <strong>{p.name}</strong>
                    <Badge variant='outline' className={platformStatusTone(p.status)}>
                      {statusNames[p.status]}
                    </Badge>
                  </button>
                ))}
              </div>
            </ChartCard>
          </DashboardGrid>
          <DashboardGrid className={styles.entries}>
            <ChartCard
              title='品牌印象'
              className={styles.entryCard}
              actions={<DetailEntry onClick={() => showSection('impressions')}>全部 ›</DetailEntry>}
            >
              <div className={styles.previewTags}>
                {stats.impressions.slice(0, 3).map((v, i) => (
                  <button
                    key={i}
                    className={styles.tag}
                    onClick={() => openRecord(data.samples.find((s) => s.id === v.sampleId)!)}
                  >
                    {v.text}
                  </button>
                ))}
              </div>
              <p className={styles.muted}>
                {stats.impressions.length ? 'AI样本描述，未经核实' : '尚无可追溯的品牌描述'}
              </p>
            </ChartCard>
            <ChartCard
              title='网络信源'
              className={styles.entryCard}
              actions={<DetailEntry onClick={() => showSection('sources')}>详情 ›</DetailEntry>}
            >
              <p className={styles.entryValue}>
                {stats.sources.length} <span>条原始返回</span>
              </p>
              <p className={styles.muted}>
                {uniqueLinks} 个去重链接 · {citedCount} 条明确引用
              </p>
            </ChartCard>
            <ChartCard
              title='监测记录'
              className={styles.entryCard}
              actions={<DetailEntry onClick={() => showSection('records')}>全部 ›</DetailEntry>}
            >
              <p className={styles.entryValue}>
                {stats.valid.length} <span>份有效回答</span>
              </p>
              <p className={styles.muted}>最后监测 {recentDate ?? '暂无'} · 含完整原文及搜索过程</p>
            </ChartCard>
          </DashboardGrid>
        </div>
        <Sheet
          open={!!drawer || !!section}
          onOpenChange={(open) => {
            if (!open) {
              setDrawer(null);
              setSection(null);
            }
          }}
        >
          <SheetContent
            style={{ width: 'min(var(--dashboard-sheet-width-lg), 100vw)', maxWidth: '100vw' }}
            className={cn('w-full max-w-none gap-0 p-0', styles.page)}
          >
            <SheetHeader className='border-b p-5 pr-12'>
              <SheetTitle>{drawer?.title ?? (section && sectionTitles[section])}</SheetTitle>
              <SheetDescription>
                本地真实采集样本 · 内容未经医院核实 · 检测关键词：{brand.keyword}
              </SheetDescription>
            </SheetHeader>
            <div className={styles.detailBody}>
              {drawer && (section || drawer.recordId) && (
                <Button
                  variant='ghost'
                  size='sm'
                  className={styles.backButton}
                  onClick={() =>
                    drawer.recordId && drawer.ids.length > 1
                      ? setDrawer({ ...drawer, recordId: undefined })
                      : setDrawer(null)
                  }
                >
                  ‹ 返回{drawer.recordId && drawer.ids.length > 1 ? '样本列表' : '分析详情'}
                </Button>
              )}
              {!drawer && section ? (
                <>
                  {section === 'competition' && (
                    <div className={styles.expanded}>
                      {' '}
                      <section id='brand-peers'>
                        <div className={styles.header}>
                          <h2 className={styles.sectionTitle}>同行竞争分析</h2>
                          <span className={styles.muted}>
                            同一批最终回答 · 非真实商业市场占有率
                          </span>
                        </div>
                      </section>
                      <div className={styles.two}>
                        <Panel
                          title='行业声量份额'
                          note={`分母：已识别对象的提及样本数之和 ${stats.totalVoice}`}
                        >
                          {stats.totalVoice ? (
                            <div className='relative'>
                              <ChartContainer
                                className={styles.chart}
                                config={{ value: { label: '提及样本数' } }}
                              >
                                <PieChart>
                                  <ChartTooltip
                                    content={
                                      <ChartTooltipContent
                                        formatter={(v, n) => [
                                          `${v} 份 · ${((Number(v) / stats.totalVoice) * 100).toFixed(1)}%`,
                                          String(n)
                                        ]}
                                      />
                                    }
                                  />
                                  <Pie
                                    data={voice}
                                    dataKey='value'
                                    nameKey='name'
                                    innerRadius='65%'
                                    outerRadius='90%'
                                    paddingAngle={2}
                                    stroke='var(--card)'
                                    isAnimationActive={false}
                                  />
                                </PieChart>
                              </ChartContainer>
                              <div className='pointer-events-none absolute inset-0 flex flex-col items-center justify-center'>
                                <strong className='text-dashboard-accent-text text-2xl font-semibold'>
                                  {pct(stats.own.share)}
                                </strong>
                                <span className={styles.muted}>自身品牌声量</span>
                              </div>
                            </div>
                          ) : (
                            <Empty>暂无声量样本，不能计算份额</Empty>
                          )}
                          <div className={styles.voiceLegend}>
                            {voice.map((v) => (
                              <div key={v.name}>
                                <i className={styles.dot} style={{ background: v.fill }} />
                                <span className='min-w-0 flex-1'>{v.name}</span>
                                <strong>
                                  {v.value} 份 ·{' '}
                                  {stats.totalVoice
                                    ? ((v.value / stats.totalVoice) * 100).toFixed(1)
                                    : '—'}
                                  %
                                </strong>
                              </div>
                            ))}
                          </div>
                        </Panel>
                        <Panel
                          title='行业声量份额趋势'
                          note='自身品牌突出显示 · 首轮只展示真实单日数据点'
                        >
                          {stats.trend.length ? (
                            <ChartContainer
                              className={styles.chart}
                              config={Object.fromEntries(
                                voiceMain.map((p, i) => [
                                  p.id,
                                  {
                                    label: p.name,
                                    color: p.own
                                      ? 'var(--chart-1)'
                                      : seriesColors[(i - 1) % seriesColors.length]
                                  }
                                ])
                              )}
                            >
                              <LineChart
                                data={stats.trend}
                                margin={{ top: 12, right: 18, left: 0, bottom: 8 }}
                              >
                                <CartesianGrid vertical={false} strokeDasharray='3 5' />
                                <XAxis
                                  dataKey='date'
                                  tickFormatter={(v) => String(v).slice(5)}
                                  tickLine={false}
                                  axisLine={false}
                                />
                                <YAxis
                                  width={42}
                                  domain={[0, 100]}
                                  tickFormatter={(v) => `${v}%`}
                                  axisLine={false}
                                  tickLine={false}
                                />
                                <ChartTooltip
                                  content={
                                    <ChartTooltipContent
                                      formatter={(v, n) => [pct(Number(v)), String(n)]}
                                    />
                                  }
                                />
                                {voiceMain.map((p, i) => (
                                  <Line
                                    key={p.id}
                                    dataKey={p.id}
                                    name={p.name}
                                    stroke={
                                      p.own
                                        ? 'var(--chart-1)'
                                        : seriesColors[(i - 1) % seriesColors.length]
                                    }
                                    strokeWidth={p.own ? 3 : 1.5}
                                    dot={{ r: p.own ? 5 : 3 }}
                                    isAnimationActive={false}
                                  />
                                ))}
                              </LineChart>
                            </ChartContainer>
                          ) : (
                            <Empty>暂无历史数据</Empty>
                          )}
                          <p className={styles.muted}>
                            自身品牌即使声量为 0 也会保留。长时间序列将在后续真实数据积累后显示。
                          </p>
                        </Panel>
                      </div>
                      <Panel
                        title='完整同行排行榜'
                        note={`自身品牌固定置顶 · 其余按提及样本数排序 · ${stats.peers.filter((p) => p.mentions > 0).length} 个有声量对象`}
                        action={
                          <div className={styles.filters}>
                            <Input
                              aria-label='搜索同行'
                              placeholder='搜索医院或专家'
                              value={peerSearch}
                              onChange={(e) => {
                                setPeerSearch(e.target.value);
                                setPeerPage(1);
                              }}
                            />
                            {target === 'hospital' && (
                              <Selector
                                label='医院性质'
                                value={nature}
                                onChange={(v) => {
                                  setNature(v);
                                  setPeerPage(1);
                                }}
                                options={[
                                  { value: 'all', label: '全部医院' },
                                  { value: 'public', label: '公立医院' },
                                  { value: 'private', label: '民营眼科机构' },
                                  { value: 'unknown', label: '性质待确认' }
                                ]}
                              />
                            )}
                          </div>
                        }
                      >
                        <div className={styles.tableWrap}>
                          <Table>
                            <TableHeader>
                              <TableRow>
                                {[
                                  '排名',
                                  target === 'hospital' ? '医院 / 机构名称' : '专家名称',
                                  '提及样本数',
                                  'AI 提及率',
                                  '声量份额',
                                  '单独推荐次数',
                                  '平台覆盖',
                                  '操作'
                                ].map((h) => (
                                  <TableHead key={h}>{h}</TableHead>
                                ))}
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {shownPeers.map((p) => (
                                <TableRow key={p.id} className={p.own ? styles.ownRow : undefined}>
                                  <TableCell>{p.rank ?? '未上榜'}</TableCell>
                                  <TableCell className={styles.name}>
                                    <strong>{p.name}</strong>
                                    {p.own && (
                                      <Badge variant='outline' className='ml-2'>
                                        自身品牌
                                      </Badge>
                                    )}
                                    {target === 'hospital' && (
                                      <p className={styles.muted}>性质待确认</p>
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    {p.mentions} / {stats.valid.length}
                                  </TableCell>
                                  <TableCell>{pct(p.rate)}</TableCell>
                                  <TableCell>{pct(p.share)}</TableCell>
                                  <TableCell>{p.own ? p.solo : '未评估'}</TableCell>
                                  <TableCell>{p.platforms}</TableCell>
                                  <TableCell>
                                    <Button
                                      variant='ghost'
                                      size='sm'
                                      aria-label={`查看${p.name}同行详情`}
                                      onClick={() => openPeer(p)}
                                    >
                                      原文证据
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                        <Pagination
                          total={peers.length}
                          page={currentPeerPage}
                          pages={peerPages}
                          onChange={setPeerPage}
                        />
                        <p className={styles.muted}>
                          医院性质尚未独立核验；公立 /
                          民营筛选仅保留已确认对象，目前没有已确认同行。自身品牌始终保留。
                        </p>
                      </Panel>
                    </div>
                  )}
                  {section === 'sources' && (
                    <>
                      <p className={styles.notice}>
                        原始返回 {stats.sources.length} 条；非空URL去重后 {uniqueLinks}{' '}
                        个链接（不代表文章实体去重）；明确引用 {citedCount} 条，引用状态未返回{' '}
                        {stats.sources.filter((s) => s.cited === null).length}{' '}
                        条。官方归属未单独核实，不把搜索结果当作已引用。
                      </p>{' '}
                      <div className={styles.expanded}>
                        {' '}
                        <div className={styles.header}>
                          <h2 className={styles.sectionTitle}>网络信源分析</h2>
                          <span className={styles.muted}>信源曝光与最终回答提及独立统计</span>
                        </div>
                        <div className={styles.three}>
                          <Panel title='原始返回信源' note='未跨平台去重 · 含非文章链接'>
                            <strong className='text-3xl font-semibold'>
                              {stats.sources.length}
                              <span className={styles.muted}> 条 / 当前范围</span>
                            </strong>
                            <p className={styles.muted}>
                              六份原始样本合计{' '}
                              {data.samples.reduce((n, s) => n + s.sources.length, 0)}{' '}
                              条；当前范围文章 / 网页 {stats.articles.length} 条。
                            </p>
                            {data.platforms.map((p) => (
                              <div className={styles.header} key={p.id}>
                                <span className={styles.muted}>{p.name}</span>
                                <strong className='text-xs'>
                                  {stats.records.some((s) => s.platform === p.id) ? (
                                    stats.sources.filter((s) => s.platform === p.id).length
                                  ) : (
                                    <span className='text-muted-foreground'>未测试</span>
                                  )}
                                </strong>
                              </div>
                            ))}
                          </Panel>
                          <Panel title='来源网站排行' note='仅统计文章 / 网页记录，导航与图片排除'>
                            {stats.domains.slice(0, 8).map((d) => (
                              <div key={d.name} className={styles.header}>
                                <span className={styles.muted}>{d.name}</span>
                                <strong className='text-xs'>{d.count}</strong>
                              </div>
                            ))}
                            {!stats.domains.length && <Empty>暂无文章类信源</Empty>}
                          </Panel>
                          <Panel
                            title='品牌相关搜索词'
                            note='只展示采集返回的实际搜索词，不将思考计划冒充执行'
                          >
                            {keywords.map((k, i) => (
                              <button
                                key={i}
                                className={styles.tag}
                                onClick={() => openRecord(k.sample)}
                              >
                                <Highlight text={k.text} keyword={brand.keyword} />
                                <small>{platformName(k.sample.platform)} · 原始搜索记录</small>
                              </button>
                            ))}
                            {!keywords.length && <Empty>未返回命中当前品牌的实际搜索词</Empty>}
                          </Panel>
                        </div>
                        <Panel
                          title='网络信源记录'
                          note='品牌相关性仅根据标题及摘要的明确命中；缺失字段不补全'
                          action={
                            <Button
                              variant='outline'
                              size='sm'
                              onClick={() => setSourceOnly((v) => !v)}
                            >
                              {sourceOnly ? '查看全部信源' : '仅看品牌相关'}
                            </Button>
                          }
                        >
                          <div className={styles.sourceList}>
                            {sourceRows.map((s) => (
                              <div key={s.id}>
                                <p className={styles.muted}>{platformName(s.platform)}</p>
                                <ReferenceCard source={s} keyword={brand.keyword} />
                              </div>
                            ))}
                          </div>
                          {!sourceRows.length && (
                            <Empty>
                              {sourceOnly
                                ? '未发现标题或摘要明确命中品牌的信源，不将全体检索信源记为品牌曝光。'
                                : '暂无信源记录'}
                            </Empty>
                          )}
                        </Panel>
                      </div>
                    </>
                  )}
                  {(section === 'records' || section === 'history') && (
                    <>
                      {' '}
                      <Panel
                        title='最新品牌监测记录'
                        note='按当前对象的原始监测问题统计'
                        action={
                          <Input
                            aria-label='筛选监测问题'
                            placeholder='搜索监测问题'
                            value={question}
                            onChange={(e) => {
                              setQuestion(e.target.value);
                              setRecordPage(1);
                            }}
                          />
                        }
                      >
                        <div className={styles.tableWrap}>
                          <Table>
                            <TableHeader>
                              <TableRow>
                                {[
                                  '采集日期',
                                  'AI 平台',
                                  '监测问题',
                                  '品牌提及',
                                  '推荐状态',
                                  '评价倾向',
                                  '出现位置',
                                  '信源',
                                  '操作'
                                ].map((t) => (
                                  <TableHead key={t}>{t}</TableHead>
                                ))}
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {records
                                .slice((currentRecordPage - 1) * 5, currentRecordPage * 5)
                                .map((s) => (
                                  <TableRow key={s.id}>
                                    <TableCell>{s.date}</TableCell>
                                    <TableCell>{platformName(s.platform)}</TableCell>
                                    <TableCell className={styles.question}>{s.query}</TableCell>
                                    <TableCell>
                                      {!s.valid ? (
                                        <span className={visuals.statusError}>采集失败</span>
                                      ) : s.analyses[target].answer.count ? (
                                        `已提及 · ${s.analyses[target].answer.count} 次`
                                      ) : (
                                        '未提及'
                                      )}
                                    </TableCell>
                                    <TableCell>
                                      {statusNames[s.analyses[target].recommendation]}
                                    </TableCell>
                                    <TableCell
                                      className={sentimentTone(s.analyses[target].sentiment)}
                                    >
                                      {sentimentNames[s.analyses[target].sentiment]}
                                    </TableCell>
                                    <TableCell className={styles.name}>
                                      {s.analyses[target].position}
                                    </TableCell>
                                    <TableCell>{s.sources.length}</TableCell>
                                    <TableCell>
                                      <Button
                                        variant='ghost'
                                        size='sm'
                                        aria-label={`查看${platformName(s.platform)}监测详情`}
                                        onClick={() => openRecord(s)}
                                      >
                                        查看详情
                                      </Button>
                                    </TableCell>
                                  </TableRow>
                                ))}
                            </TableBody>
                          </Table>
                        </div>
                        {!records.length && (
                          <Empty>暂无匹配的监测记录；未把“未测试”填成“未提及”</Empty>
                        )}
                        <Pagination
                          total={records.length}
                          page={currentRecordPage}
                          pages={recordPages}
                          onChange={setRecordPage}
                        />
                      </Panel>
                    </>
                  )}
                  {section === 'platforms' && (
                    <>
                      {' '}
                      <div className={styles.platforms}>
                        {stats.platformStates.map((p) => (
                          <button
                            key={p.id}
                            className={styles.platform}
                            title={
                              p.samples ? `${p.samples} 份相关问题样本` : '本筛选范围无相关问题样本'
                            }
                            disabled={!p.sampleIds.length}
                            onClick={() =>
                              open(
                                `${p.name} · 监测样本`,
                                stats.records.filter((s) => s.platform === p.id)
                              )
                            }
                          >
                            <strong>{p.name}</strong>
                            <Badge variant='outline' className={platformStatusTone(p.status)}>
                              {statusNames[p.status]}
                            </Badge>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {section === 'impressions' && (
                    <>
                      <p className={styles.notice}>
                        以下描述来自AI回答，未经核实。点击标签查看来源平台、品牌相关性判断依据及原始回答。
                      </p>{' '}
                      {stats.impressions.length ? (
                        <div className={styles.tags}>
                          {stats.impressions.map((v, i) => (
                            <button
                              className={styles.tag}
                              key={`${v.sampleId}-${i}`}
                              onClick={() =>
                                openRecord(data.samples.find((s) => s.id === v.sampleId)!)
                              }
                            >
                              {v.text}
                              <small>{platformName(v.platform)}</small>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <Empty>尚无可追溯的品牌描述</Empty>
                      )}
                    </>
                  )}
                  {section === 'detection' && (
                    <div className={styles.expanded}>
                      {' '}
                      <Panel
                        title='品牌检测范围'
                        note='当前相关问题范围内的四类记录；仅第一类进入核心品牌提及率'
                      >
                        <div className={styles.auxiliary}>
                          {stats.auxiliary.map((d) => (
                            <div key={d.key}>
                              <strong>{dimensionNames[d.key]}</strong>
                              {d.samples} 份命中 · {d.count} 次出现
                              <br />
                              <span className={styles.muted}>
                                {d.key === 'answer' ? '计入核心指标' : '辅助分析，不计入核心指标'}
                              </span>
                            </div>
                          ))}
                        </div>
                        {crossSignals.length > 0 && (
                          <div className={styles.notice}>
                            <p>
                              跨问题辅助线索：以下记录来自其他监测问题，不计入当前对象的核心统计分母。
                            </p>
                            {crossSignals.map((s) => (
                              <Button
                                variant='link'
                                size='sm'
                                key={s.id}
                                onClick={() => openRecord(s)}
                              >
                                {platformName(s.platform)} · 查看跨问题辅助命中
                              </Button>
                            ))}
                          </div>
                        )}
                      </Panel>
                    </div>
                  )}
                  {section === 'limits' && (
                    <div className={styles.notice}>
                      <strong className='text-foreground'>样本与统计说明</strong>
                      {data.limitations.map((l) => (
                        <p key={l}>{l}</p>
                      ))}
                      <p>
                        已知原始采集历史消耗{' '}
                        {data.samples.reduce((n, s) => n + (s.credits ?? 0), 0)} 点；
                        {data.samples.some((s) => s.credits === null)
                          ? '部分渠道未提供用量，不按零消耗计算。'
                          : ''}
                        本地解析与页面查看不调用模型，采集及分析在外部完成。
                      </p>
                    </div>
                  )}
                </>
              ) : selected ? (
                <SampleDetail
                  sample={selected}
                  target={target}
                  keyword={brand.keyword}
                  data={data}
                  tab={detailTab}
                  onTab={setDetailTab}
                  entity={drawer?.entity}
                />
              ) : (
                <>
                  {drawer?.entity && (
                    <div className={styles.notice}>
                      {drawer.entity.name}：{drawer.entity.mentions} 份提及样本，AI 提及率{' '}
                      {pct(drawer.entity.rate)}，声量份额 {pct(drawer.entity.share)}。
                    </div>
                  )}
                  {drawer?.ids.map((id) => {
                    const s = data.samples.find((s) => s.id === id)!;
                    return (
                      <button
                        key={id}
                        className={styles.listButton}
                        onClick={() => setDrawer((d) => (d ? { ...d, recordId: id } : d))}
                      >
                        <span>
                          <strong>
                            {platformName(s.platform)} · {s.date}
                          </strong>
                          <br />
                          {s.query}
                        </span>
                        <Icons.chevronRight className='size-4' />
                      </button>
                    );
                  })}
                  {!drawer?.ids.length && <Empty>当前范围没有对应样本，保留空状态。</Empty>}
                </>
              )}
            </div>
          </SheetContent>
        </Sheet>
      </PageContainer>
    </div>
  );
}
function Pagination({
  total,
  page,
  pages,
  onChange
}: {
  total: number;
  page: number;
  pages: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className={styles.pagination}>
      <span className={styles.muted}>
        共 {total} 条 · 第 {page} / {pages} 页
      </span>
      <div className='flex gap-2'>
        <Button size='sm' variant='outline' disabled={page <= 1} onClick={() => onChange(page - 1)}>
          上一页
        </Button>
        <Button
          size='sm'
          variant='outline'
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
        >
          下一页
        </Button>
      </div>
    </div>
  );
}
function SampleDetail({
  sample: s,
  target,
  keyword,
  data,
  tab,
  onTab,
  entity
}: {
  sample: Sample;
  target: TargetId;
  keyword: string;
  data: BrandDataset;
  tab: string;
  onTab: (v: string) => void;
  entity?: PeerRow;
}) {
  const a = s.analyses[target];
  const name = data.platforms.find((p) => p.id === s.platform)?.name;
  return (
    <Tabs value={tab} onValueChange={onTab} className={styles.detailTabs}>
      <div className={styles.notice}>
        {name} · {s.date} · {s.query}
        <br />
        采集耗时 {s.elapsedMs === null ? '未知' : `${(s.elapsedMs / 1000).toFixed(3)} 秒`} ·
        原始信源 {s.sources.length} 条 · 已剥离 {s.removedComponents} 个非正文组件
      </div>
      <TabsList>
        {[
          ['answer', '回答原文'],
          ['analysis', '品牌分析'],
          ['sources', '网络信源'],
          ['search', '搜索过程']
        ].map(([v, n]) => (
          <TabsTrigger key={v} value={v}>
            {n}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value='answer'>
        <div className={styles.detailActions}>
          <Button
            variant='outline'
            size='sm'
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(s.answer);
                toast.success('已复制清洗后的完整回答');
              } catch {
                toast.error('浏览器未允许复制，请手动选择文字。');
              }
            }}
          >
            复制回答
          </Button>
          {s.shareLink ? (
            <a
              className='text-dashboard-accent-text text-xs underline'
              href={s.shareLink}
              target='_blank'
              rel='noopener noreferrer'
            >
              跳转原始 AI 对话
            </a>
          ) : (
            <Button variant='outline' size='sm' disabled>
              原始对话链接不可用
            </Button>
          )}
        </div>
        {entity && (
          <blockquote className={styles.evidence}>
            {s.peers.find((p) => p.id === entity.id)?.evidence ?? '本回答没有提及该对象'}
          </blockquote>
        )}
        <SafeAnswer text={s.answer} keyword={keyword} />
      </TabsContent>
      <TabsContent value='analysis'>
        <dl className={styles.definition}>
          {[
            [
              '正文提及',
              a.answer.count ? `有效命中 ${a.answer.count} 次（样本数只计 1）` : '未提及'
            ],
            ['推荐程度', statusNames[a.recommendation]],
            ['出现位置', a.position],
            ['评价倾向', sentimentNames[a.sentiment]],
            ['分析方式', a.method],
            ['判断依据', a.reason],
            ['品牌描述', a.impressions.join('、') || '无可确认描述']
          ].map(([label, value]) => (
            <div key={label} className='contents'>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {a.evidence && (
          <blockquote className={styles.evidence}>
            <Highlight text={a.evidence} keyword={keyword} />
          </blockquote>
        )}
        <div className={styles.auxiliary}>
          {(['answer', 'queries', 'sources', 'process'] as const).map((key) => (
            <div key={key}>
              <strong>{dimensionNames[key]}</strong>
              {a[key].count} 次
            </div>
          ))}
        </div>
        {(['queries', 'sources', 'process'] as const).map(
          (key) =>
            a[key].count > 0 && (
              <div key={key}>
                <h3 className='my-3 text-sm font-medium'>
                  {dimensionNames[key]}命中证据（不计入核心指标）
                </h3>
                {a[key].excerpts.map((text, i) => (
                  <blockquote className={styles.evidence} key={i}>
                    <Highlight text={text} keyword={keyword} />
                  </blockquote>
                ))}
              </div>
            )
        )}
        {s.warnings.map((w) => (
          <p key={w} className={styles.muted}>
            {w}
          </p>
        ))}
      </TabsContent>
      <TabsContent value='sources'>
        <p className={styles.muted}>
          引用状态未返回不等于未引用。编号无法确认对应关系时，不把正文编号强行关联到某条信源。
        </p>
        <div className='flex flex-col gap-3'>
          {s.sources.map((r) => (
            <ReferenceCard source={r} keyword={keyword} key={r.id} />
          ))}
        </div>
        {!s.sources.length && <Empty>未返回网络信源</Empty>}
      </TabsContent>
      <TabsContent value='search'>
        {s.rounds.length ? (
          s.rounds.map((r, i) => (
            <section key={i} className={styles.source}>
              <h4>
                第 {i + 1} 轮 · {r.name}
              </h4>
              <p className={styles.muted}>{r.queryOrigin}</p>
              {r.queries.map((q, j) => (
                <p key={j}>
                  <Highlight text={q} keyword={keyword} />
                </p>
              ))}
              <details>
                <summary>搜索结果（{r.results.length} 条，非额外信源计数）</summary>
                {r.results.map((v, j) => (
                  <div key={j} className={styles.source}>
                    {v.url ? (
                      <a href={v.url} target='_blank' rel='noopener noreferrer'>
                        <Highlight text={v.title} keyword={keyword} />
                      </a>
                    ) : (
                      v.title
                    )}
                    <p>
                      <Highlight text={v.snippet ?? '摘要未返回'} keyword={keyword} />
                    </p>
                  </div>
                ))}
              </details>
            </section>
          ))
        ) : (
          <Empty>未返回结构化搜索词及搜索轮次</Empty>
        )}
        <details className={styles.source}>
          <summary>思考及执行过程（{s.process.length} 段，仅辅助分析）</summary>
          {s.process.map((p, i) => (
            <div key={i} className={styles.process}>
              <h4>{p.type}</h4>
              <Highlight text={p.text} keyword={keyword} />
            </div>
          ))}
        </details>
      </TabsContent>
    </Tabs>
  );
}
