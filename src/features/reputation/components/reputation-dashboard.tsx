'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSuspenseQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import PageContainer from '@/components/layout/page-container';
import { Card } from '@/components/ui/card';
import { DetailEntry } from '@/components/dashboard/dashboard-primitives';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription
} from '@/components/ui/sheet';
import { Icons } from '@/components/icons';
import { useAppForm } from '@/lib/form';
import { cn } from '@/lib/utils';
import { reputationBrands, reputationPlatforms, sentimentNames } from '@/lib/reputation/config';
import {
  reputationView,
  reputationThemes,
  latestSnapshot,
  dailyGrowth,
  trackingPlan,
  type ThemeStat
} from '@/lib/reputation/aggregate';
import { reputationQueries, reputationMutations } from '../api/queries';
import type {
  Platform,
  Brand,
  Assessment,
  ReputationDataset,
  AlertRules,
  ReviewStatus,
  Sentiment
} from '../api/types';
import skin from '@/components/dashboard/dashboard-visuals.module.css';
import s from './reputation-dashboard.module.css';
const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : '—');
const date = (v: string | null) =>
  v ? new Date(v).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) : '未提供';
const shortDate = (v: string | null) => (v ? date(v).split(' ')[0] : '日期缺失');
const tones = ['positive', 'neutral', 'negative'] as const;
/* Business review states use theme-derived tones plus explicit status labels. */
const statusTone = (v: ReviewStatus) =>
  v === '待关注' || v === '待核实' ? s.negative : s.positive;
function Highlight({ text, keyword }: { text: string; keyword: string }) {
  return text.split(keyword).map((part, i) => (
    <span key={i}>
      {i > 0 && <mark className={s.hit}>{keyword}</mark>}
      {part}
    </span>
  ));
}
function Empty({ children }: { children: ReactNode }) {
  return (
    <div className={s.empty}>
      <strong>暂无有效样本</strong>
      <span>{children}</span>
    </div>
  );
}
export function ReputationDashboard({ platform }: { platform: Platform }) {
  const { data } = useSuspenseQuery(reputationQueries.dashboard());
  const cache = useQueryClient();
  const invalidate = () => cache.invalidateQueries({ queryKey: ['reputation-v1'] });
  const update = useMutation({
    ...reputationMutations.update(),
    onError: (e) => toast.error(e.message),
    onSettled: invalidate
  });
  const analyze = useMutation({
    ...reputationMutations.analyze(),
    onSuccess: (result) => {
      if (result.configured)
        toast.success(
          `分析完成：新增 ${result.analyzed} 条有效分类、${result.excluded} 条排除、${result.failed} 条失败`
        );
      else toast.info(result.reason || '尚未配置口碑分析专用模型，未调用收费接口');
    },
    onError: (e) => toast.error(e.message),
    onSettled: invalidate
  });
  const [brand, setBrand] = useState<Brand>('hospital'),
    [days, setDays] = useState(0),
    [historical, setHistorical] = useState(false);
  const [calendar, setCalendar] = useState({ year: 0, month: 0, day: 0 });
  const [detail, setDetail] = useState<{ title: string; rows: Assessment[] } | null>(null),
    [postId, setPostId] = useState<string | null>(null),
    [settings, setSettings] = useState(false),
    [sort, setSort] = useState('new');
  const target = reputationBrands.find((b) => b.id === brand)!,
    platformName = reputationPlatforms.find((p) => p.id === platform)!.name;
  const view = reputationView(
    data,
    brand,
    platform,
    days,
    data.asOf,
    days === -1 ? calendar : undefined
  );
  const platformPostIds = new Set(
    data.posts.filter((p) => p.platform === platform).map((p) => p.id)
  );
  const years = [
    ...new Set(
      [
        ...data.posts.filter((p) => p.platform === platform).map((p) => p.publishedAt),
        ...data.comments.filter((c) => platformPostIds.has(c.postId)).map((c) => c.publishedAt),
        data.asOf
      ]
        .filter((v): v is string => !!v)
        .map((v) => new Date(Date.parse(v) + 8 * 3600000).getUTCFullYear())
    )
  ].toSorted((a, b) => b - a);
  const calendarChange = (next: typeof calendar) => {
    setCalendar(next);
    setDays(-1);
    setDetail(null);
    setPostId(null);
  };
  const dayCount =
    calendar.year && calendar.month
      ? new Date(Date.UTC(calendar.year, calendar.month, 0)).getUTCDate()
      : 31;
  const openRows = (title: string, rows: Assessment[]) => {
    setPostId(null);
    setDetail({ title, rows });
  };
  const openPost = (id: string) => {
    setPostId(id);
    if (!detail) setDetail({ title: '作品详情', rows: [] });
  };
  const loaded = data.posts.some((p) => p.platform === platform);
  const importedAt = data.imports?.[platform]?.importedAt || (loaded ? data.importedAt : null);
  const unhandledAlerts = view.alerts.filter((a) => a.assessment.status !== '已处理');
  const alertHistory = (data.alertHistory || []).filter(
    (a) =>
      a.assessment.brand === brand &&
      a.post.platform === platform &&
      view.visible.some((r) => r.id === a.assessment.id && r.kind === a.assessment.kind)
  );
  const allAlertRows = [
    ...new Map([...alertHistory, ...view.alerts].map((a) => [a.id, a.assessment])).values()
  ];
  const alertCounters = [
    {
      label: '正向传播提醒',
      value: unhandledAlerts.filter((a) => a.type === 'positive').length,
      rows: unhandledAlerts.filter((a) => a.type === 'positive').map((a) => a.assessment),
      icon: Icons.trendingUp,
      tone: s.positive
    },
    {
      label: '负面舆情报警',
      value: unhandledAlerts.filter((a) => a.type === 'negative').length,
      rows: unhandledAlerts.filter((a) => a.type === 'negative').map((a) => a.assessment),
      icon: Icons.warning,
      tone: s.negative
    }
  ];
  const currentPost = postId ? data.posts.find((p) => p.id === postId) : undefined;
  const at = (a: Assessment) =>
    a.kind === 'post' ? view.posts.get(a.id)?.publishedAt : view.comments.get(a.id)?.publishedAt;
  const sorted = [...(detail?.rows ?? [])].toSorted((a, b) => {
    return (sort === 'new' ? -1 : 1) * (at(a) || '').localeCompare(at(b) || '');
  });
  const themes = reputationThemes(
    data,
    brand,
    platform,
    days,
    data.asOf,
    days === -1 ? calendar : undefined
  );
  const recordPlatform = (a: Assessment) => {
    const postId = a.kind === 'post' ? a.id : data.comments.find((c) => c.id === a.id)?.postId;
    return data.posts.find((p) => p.id === postId)?.platform ?? platform;
  };
  const importance = (a: Assessment) =>
    view.alerts.some((alert) => alert.assessment.id === a.id && alert.assessment.kind === a.kind) ||
    a.risk
      ? 1
      : 0;
  const recentRows = view.visible
    .filter((a) => !a.excluded && ['positive', 'neutral', 'negative'].includes(a.sentiment))
    .toSorted((a, b) => importance(b) - importance(a) || (at(b) || '').localeCompare(at(a) || ''));
  const openTheme = (topic: ThemeStat, tone: 'positive' | 'negative') =>
    openRows(
      `${tone === 'positive' ? '正向品牌印象' : '负面反馈问题'}：${topic.topic}`,
      topic.samples
        .map((sample) =>
          data.assessments.find(
            (a) => a.id === sample.id && a.kind === sample.kind && a.brand === brand
          )
        )
        .filter((a): a is Assessment => !!a)
    );
  const themeBlock = (items: ThemeStat[], tone: 'positive' | 'negative') =>
    themes.pending ? (
      <p className={s.themePending}>待 AI 分析：当前没有可靠主题标注，不展示示例主题。</p>
    ) : items.length ? (
      <div className={s.themeList}>
        {items.map((item) => (
          <button
            key={item.topic}
            className={cn(s.themeChip, tone === 'positive' ? s.themePositive : s.themeNegative)}
            onClick={() => openTheme(item, tone)}
          >
            <span>{item.topic}</span>
            <strong>{item.count}</strong>
          </button>
        ))}
      </div>
    ) : (
      <p className={s.note}>暂无可归纳的有效主题</p>
    );
  const statusControl = (a: Assessment) =>
    data.canManage ? (
      <NativeSelect
        aria-label={`处理状态-${a.kind}-${a.id}`}
        value={a.status}
        disabled={update.isPending}
        onChange={(e) =>
          update.mutate({
            action: 'status',
            id: a.id,
            kind: a.kind,
            brand: a.brand,
            status: e.target.value as ReviewStatus
          })
        }
      >
        {['待关注', '待核实', '已核实', '已处理'].map((v) => (
          <NativeSelectOption key={v}>{v}</NativeSelectOption>
        ))}
      </NativeSelect>
    ) : (
      <Badge variant='outline' className={statusTone(a.status)}>
        {a.status}
      </Badge>
    );
  const classifyControl = (a: Assessment) =>
    data.canManage ? (
      <div className={s.toolbar}>
        <NativeSelect
          aria-label={`品牌归属-${a.kind}-${a.id}`}
          value={a.brand}
          disabled={update.isPending}
          onChange={(e) =>
            update.mutate({
              action: 'classify',
              id: a.id,
              kind: a.kind,
              brand: e.target.value as Brand,
              sentiment: a.sentiment
            })
          }
        >
          {reputationBrands.map((b) => (
            <NativeSelectOption key={b.id} value={b.id}>
              {b.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label={`情感分类-${a.kind}-${a.id}`}
          value={a.sentiment}
          disabled={update.isPending}
          onChange={(e) =>
            update.mutate({
              action: 'classify',
              id: a.id,
              kind: a.kind,
              brand: a.brand,
              sentiment: e.target.value as Sentiment
            })
          }
        >
          {(['positive', 'neutral', 'negative', 'unknown'] as const).map((v) => (
            <NativeSelectOption key={v} value={v}>
              {sentimentNames[v]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    ) : null;
  const currentRows =
    detail?.rows.map(
      (a) =>
        data.assessments.find((x) => x.id === a.id && x.kind === a.kind && x.brand === a.brand) ?? a
    ) ?? [];
  function assessmentRow(a: Assessment) {
    const c = a.kind === 'comment' ? data.comments.find((c) => c.id === a.id) : undefined;
    const p = data.posts.find((p) => p.id === (c?.postId ?? a.id))!;
    const live =
      data.assessments.find((x) => x.kind === a.kind && x.id === a.id && x.brand === a.brand) ?? a;
    return (
      <article key={`${a.kind}:${a.id}`} className={s.record}>
        <div className={s.recordBody}>
          <div className={s.titleRow}>
            <Badge
              variant='outline'
              className={
                tones.includes(a.sentiment as (typeof tones)[number])
                  ? s[a.sentiment as (typeof tones)[number]]
                  : ''
              }
            >
              {sentimentNames[a.sentiment]}
              {a.mixed ? ' · 混合评价' : ''}
            </Badge>
            {statusControl(live)}
          </div>
          {classifyControl(live)}
          <p className={s.original}>
            <Highlight text={c?.text ?? p.text} keyword={target.keyword} />
          </p>
          <div className={s.meta}>
            {a.kind === 'post'
              ? p.author
              : a.exclusionCode === 'suspected-official'
                ? '疑似官方回复（待核实）'
                : '用户评论（不展示身份）'}{' '}
            · {date(c?.publishedAt ?? p.publishedAt)} · 评价对象：{a.target}
          </div>
          <div className={s.evidence}>
            <strong>判断依据：</strong>
            {a.reason}
            {a.reviewMethod && (
              <p className={s.note}>
                {a.reviewMethod === '模型分析'
                  ? '分析来源：模型自动分类，可按需人工纠错。'
                  : a.reviewMethod === '人工纠错'
                    ? '分类来源：管理者人工纠错，优先于模型结果。'
                    : '分类来源：本地原文及上下文试审记录。'}
              </p>
            )}
            {view.alerts.find(
              (alert) => alert.assessment.id === a.id && alert.assessment.kind === a.kind
            ) && (
              <p>
                预警原因：
                {view.alerts
                  .find(
                    (alert) => alert.assessment.id === a.id && alert.assessment.kind === a.kind
                  )!
                  .reasons.join('；')}
              </p>
            )}
            <br />
            <strong>原文证据：</strong>
            <Highlight text={a.evidence} keyword={target.keyword} />
            {a.excluded && (
              <>
                <br />
                已排除有效统计、排行榜及正式预警
              </>
            )}
          </div>
          {c?.parentText && <p className={s.note}>一级评论上下文：{c.parentText}</p>}
          {c?.quoteText && <p className={s.note}>引用评论上下文：{c.quoteText}</p>}
          <div className={s.titleRow}>
            <span className={s.note}>
              来源作品：{p.title}{' '}
              <a
                href={p.url}
                target='_blank'
                rel='noopener noreferrer'
                className='text-dashboard-accent-text underline'
              >
                原始作品链接
              </a>
            </span>
            <Button variant='outline' size='sm' onClick={() => openPost(p.id)}>
              查看来源作品
            </Button>
          </div>
        </div>
      </article>
    );
  }
  return (
    <div className={cn(skin.frame, s.root)} data-slot='reputation-dashboard'>
      <PageContainer>
        <div className={s.stack}>
          <div className={s.titleRow}>
            <nav className={s.platforms} aria-label='监测平台'>
              {reputationPlatforms.map((p) => (
                <Link
                  key={p.id}
                  href={`/dashboard/reputation/${p.id}`}
                  aria-current={platform === p.id ? 'page' : undefined}
                  className={cn(s.platform, platform === p.id && s.platformActive)}
                >
                  {p.name}
                </Link>
              ))}
            </nav>
          </div>
          <div className={s.titleRow}>
            <div className={s.toolbar}>
              <div className='bg-muted flex rounded-lg p-1' role='group' aria-label='监测品牌'>
                {reputationBrands.map((b) => (
                  <Button
                    key={b.id}
                    variant={brand === b.id ? 'secondary' : 'ghost'}
                    size='sm'
                    aria-pressed={brand === b.id}
                    onClick={() => {
                      setBrand(b.id);
                      setDetail(null);
                      setPostId(null);
                    }}
                  >
                    {b.name}
                  </Button>
                ))}
              </div>
              <NativeSelect
                aria-label='时间范围'
                value={days}
                onChange={(e) => {
                  setDays(Number(e.target.value));
                  setCalendar({ year: 0, month: 0, day: 0 });
                  setDetail(null);
                  setPostId(null);
                }}
              >
                {[
                  [0, '全部历史测试样本'],
                  [-1, '按年月日'],
                  [7, '最近7天'],
                  [30, '最近30天'],
                  [90, '最近90天']
                ].map(([n, label]) => (
                  <NativeSelectOption key={n} value={n}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label='筛选年份'
                value={calendar.year}
                onChange={(e) => calendarChange({ year: Number(e.target.value), month: 0, day: 0 })}
              >
                <NativeSelectOption value={0}>全部年份</NativeSelectOption>
                {years.map((y) => (
                  <NativeSelectOption key={y} value={y}>
                    {y}年
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label='筛选月份'
                value={calendar.month}
                disabled={!calendar.year}
                onChange={(e) =>
                  calendarChange({ ...calendar, month: Number(e.target.value), day: 0 })
                }
              >
                <NativeSelectOption value={0}>全部月份</NativeSelectOption>
                {Array.from({ length: 12 }, (_, i) => (
                  <NativeSelectOption key={i + 1} value={i + 1}>
                    {i + 1}月
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label='筛选日期'
                value={calendar.day}
                disabled={!calendar.month}
                onChange={(e) => calendarChange({ ...calendar, day: Number(e.target.value) })}
              >
                <NativeSelectOption value={0}>全部日期</NativeSelectOption>
                {Array.from({ length: dayCount }, (_, i) => (
                  <NativeSelectOption key={i + 1} value={i + 1}>
                    {i + 1}日
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <Badge variant='outline'>{platformName}</Badge>
              <Button
                variant='outline'
                size='sm'
                aria-pressed={historical}
                onClick={() => setHistorical(!historical)}
              >
                {historical ? '返回近30天正式榜单' : '查看历史样本预览'}
              </Button>
            </div>
            <Badge variant='outline'>本地测试样本</Badge>
          </div>
          <div className={s.meta}>
            <span>检测关键词：{target.keyword}</span>
            <span>数据更新：{loaded ? date(importedAt) : '待接入'}</span>
            <span>按发布时间筛选（北京时间）</span>
            <span>
              {data.assessments.some((assessment) => assessment.aiAnalyzed)
                ? '已读取已保存的 AI 分析 · 无自动采集 · 刷新不调用模型'
                : '仅本地解析 · 无自动采集 · 无模型调用'}
            </span>
          </div>
          <div className={s.pair}>
            {[
              ['外部作品品牌口碑', view.postStats, view.works, 'post'],
              ['评论区品牌口碑', view.commentStats, view.replies, 'comment']
            ].map(([title, raw, rows, key]) => {
              const stat = raw as typeof view.postStats,
                items = rows as Assessment[];
              let offset = 0;
              return (
                <Card
                  className={cn(
                    skin.panel,
                    s.moodCard,
                    key === 'post' ? s.worksGradient : s.commentsGradient
                  )}
                  key={key as string}
                >
                  <div className={s.titleRow}>
                    <h2 className={skin.panelTitle}>{title as string}</h2>
                    <DetailEntry onClick={() => openRows(`${title} · 全部有效样本`, items)}>
                      完整详情 ›
                    </DetailEntry>
                    <Badge variant='outline'>
                      {stat.total} {key === 'post' ? '篇' : '条'}有效样本
                    </Badge>
                  </div>
                  <div className={s.moodHeadline}>
                    <div>
                      <span className={s.note}>正面评价率</span>
                      <button
                        className={s.moodValue}
                        aria-label={`查看${key === 'post' ? '作品' : '评论'}正面评价率`}
                        onClick={() =>
                          openRows(
                            `${title} · 正面`,
                            items.filter((a) => a.sentiment === 'positive')
                          )
                        }
                      >
                        {stat.total ? pct(stat.positive, stat.total) : '暂无数据'}
                      </button>
                      <p className={s.note}>
                        {stat.positive} / {stat.total}{' '}
                        {key === 'post' ? '篇外部作品' : '条有效评论'}
                      </p>
                    </div>
                    {stat.total ? (
                      <div className={s.donutRow}>
                        <div className={s.donut}>
                          <svg viewBox='0 0 120 120' aria-label={`${title}环形图`}>
                            <circle
                              cx='60'
                              cy='60'
                              r='45'
                              fill='none'
                              stroke='var(--muted)'
                              strokeWidth='15'
                            />
                            {tones.map((t) => {
                              const length = (stat[t] / stat.total) * 282.743;
                              const start = offset;
                              offset += length;
                              return stat[t] > 0 ? (
                                <circle
                                  key={t}
                                  className={s.arc}
                                  cx='60'
                                  cy='60'
                                  r='45'
                                  fill='none'
                                  stroke={`var(--sentiment-${t})`}
                                  strokeWidth='15'
                                  strokeDasharray={`${length} ${282.743 - length}`}
                                  strokeDashoffset={-start}
                                  role='button'
                                  tabIndex={0}
                                  aria-label={`${title}${sentimentNames[t]}图形`}
                                  onClick={() =>
                                    openRows(
                                      `${title} · ${sentimentNames[t]}`,
                                      items.filter((a) => a.sentiment === t)
                                    )
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      openRows(
                                        `${title} · ${sentimentNames[t]}`,
                                        items.filter((a) => a.sentiment === t)
                                      );
                                    }
                                  }}
                                />
                              ) : null;
                            })}
                          </svg>
                          <div className={s.center}>
                            <strong>{stat.total}</strong>
                            <small>有效样本</small>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <Empty>
                        {loaded
                          ? '当前品牌及时间范围暂无有效评价'
                          : '平台尚未接入，等待提供实际样本'}
                      </Empty>
                    )}
                  </div>
                  <div className={s.legend}>
                    {tones.map((t) => (
                      <button
                        key={t}
                        aria-label={`${title}${sentimentNames[t]}详情`}
                        onClick={() =>
                          openRows(
                            `${title} · ${sentimentNames[t]}`,
                            items.filter((a) => a.sentiment === t)
                          )
                        }
                      >
                        <span className={s[t]}>
                          <i className={s.dot} />
                          {sentimentNames[t]}
                        </span>
                        <span>
                          {stat[t]}{' '}
                          <span className='text-muted-foreground ml-2'>
                            {pct(stat[t], stat.total)}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                  <p className={s.note}>
                    {key === 'post'
                      ? '仅统计明确涉及本品牌的非官方作品'
                      : '结合原文及回复上下文确认品牌；排除官方回复、广告与无关评价'}
                  </p>
                </Card>
              );
            })}
            {(['positive', 'negative'] as const).map((tone, index) => {
              const counter = alertCounters[index];
              const ranked = view.ranked(tone, historical);
              return (
                <Card
                  key={tone}
                  className={cn(
                    skin.panel,
                    s.analysisPanel,
                    tone === 'positive' ? s.positivePanel : s.negativePanel
                  )}
                >
                  <div className={s.titleRow}>
                    <h2 className={cn(skin.panelTitle, s[tone])}>
                      {tone === 'positive' ? '正向品牌分析' : '负面品牌分析'}
                    </h2>
                    <button
                      className={s.analysisCount}
                      onClick={() => openRows(counter.label, counter.rows)}
                      aria-label={`查看${counter.label}`}
                    >
                      {counter.label}
                      <strong>{loaded ? counter.value : '—'}</strong>
                      <Icons.chevronRight className='size-3' />
                    </button>
                  </div>
                  <div className={s.analysisSub}>
                    <div className={s.titleRow}>
                      <h3 className={s.subTitle}>
                        {tone === 'positive' ? '正向品牌印象' : '负面反馈涉及问题'}
                      </h3>
                      <span className={s.note}>最多 3 个主题</span>
                    </div>
                    {themeBlock(themes[tone], tone)}
                  </div>
                  <div className={s.analysisSub}>
                    <div className={s.titleRow}>
                      <h3 className={s.subTitle}>
                        近30天{tone === 'positive' ? '正向' : '负面'}热门作品 TOP3
                      </h3>
                      <Badge variant='outline'>{historical ? '历史样本预览' : '近30天榜单'}</Badge>
                    </div>
                    {ranked.length ? (
                      ranked.map((a, i) => {
                        const p = view.posts.get(a.id)!;
                        return (
                          <article className={s.record} key={a.id}>
                            <span className={s.rank}>{i + 1}</span>
                            <div className={s.recordBody}>
                              <h4 className={s.rankTitle}>
                                <Highlight
                                  text={p.title || a.evidence || '无标题作品'}
                                  keyword={target.keyword}
                                />
                              </h4>
                              <div className={s.meta}>
                                {p.author} · {shortDate(p.publishedAt)}
                              </div>
                              <Button variant='ghost' size='sm' onClick={() => openPost(p.id)}>
                                查看详情
                                <Icons.chevronRight />
                              </Button>
                            </div>
                          </article>
                        );
                      })
                    ) : (
                      <Empty>
                        {historical
                          ? '真实有效作品不足，不补充无关内容'
                          : '最近30天暂无符合条件的外部作品'}
                      </Empty>
                    )}
                    <p className={s.note}>
                      按最新已知点赞与评论热度排序 · 不代表实时数据
                      {historical ? ' · 历史预览不作为正式排行榜' : ''}
                    </p>
                  </div>
                </Card>
              );
            })}
            <Card className={cn(skin.panel, s.latestCard, s.latestWide)}>
              <div className={s.titleRow}>
                <div>
                  <h2 className={skin.panelTitle}>最新舆情记录</h2>
                  <p className={s.note}>按重要程度与发生时间排序 · 不展示品牌归属待确认记录</p>
                </div>
                <div className={s.toolbar}>
                  <DetailEntry onClick={() => openRows('全部舆情记录', allAlertRows)}>
                    全部记录 ›
                  </DetailEntry>
                  <DetailEntry onClick={() => openRows('全部舆情记录', recentRows)}>
                    查看全部 ›
                  </DetailEntry>
                  <Button variant='outline' size='sm' onClick={() => setSettings(true)}>
                    <Icons.settings />
                    预警设置
                  </Button>
                </div>
              </div>
              {recentRows.length ? (
                <div className={s.latestList}>
                  {recentRows.slice(0, 5).map((a) => (
                    <button
                      key={`${a.kind}:${a.id}:${a.brand}`}
                      className={s.latestRow}
                      onClick={() => openRows('舆情记录详情', [a])}
                    >
                      <span className={s.latestDate}>{shortDate(at(a) ?? null)}</span>
                      <span className={s.latestPlatform}>
                        {reputationPlatforms.find((p) => p.id === recordPlatform(a))?.name ??
                          platformName}
                      </span>
                      <span className={s.latestIssue}>{a.topic || a.target || '品牌反馈'}</span>
                      <Badge variant='outline' className={s[a.sentiment as Sentiment]}>
                        {sentimentNames[a.sentiment as keyof typeof sentimentNames] ?? a.sentiment}
                      </Badge>
                      <Badge variant='outline' className={statusTone(a.status)}>
                        {a.status}
                      </Badge>
                      <Icons.chevronRight className='size-3' />
                    </button>
                  ))}
                </div>
              ) : (
                <Empty>当前筛选条件下暂无可用舆情记录</Empty>
              )}
            </Card>
          </div>
          <div className={s.footer}>
            <span>
              最近数据更新：{loaded ? date(importedAt) : '待接入'} · 当前{platformName}原始作品{' '}
              {view.posts.size} 篇
            </span>
            <DetailEntry onClick={() => openRows('监测记录及分类依据', view.visible)}>
              监测记录 ›
            </DetailEntry>
          </div>
          <Card className={cn(skin.panel, s.auditCard)}>
            <details className={s.audit}>
              <summary>人工核实与统计校验</summary>
              <p className={s.note}>
                本平台原始作品 {data.posts.filter((p) => p.platform === platform).length}{' '}
                篇；原始评论 {data.comments.filter((c) => view.posts.has(c.postId)).length}{' '}
                条。采集数量不等于有效口碑数量。
              </p>
              <div className={s.toolbar}>
                {data.canManage && (
                  <>
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={analyze.isPending}
                      onClick={() => analyze.mutate({ platform })}
                    >
                      {analyze.isPending ? '分析中…' : 'AI 分析新增内容'}
                    </Button>
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={analyze.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            '重新分析会按当前提示词复核本平台全部内容并产生额外调用费用，是否继续？'
                          )
                        )
                          analyze.mutate({ platform, force: true });
                      }}
                    >
                      重新分析
                    </Button>
                  </>
                )}
                <Button
                  size='sm'
                  variant='outline'
                  onClick={() =>
                    openRows(
                      '人工核实与分析记录',
                      view.visible.filter(
                        (a) =>
                          a.sentiment === 'pending' || a.sentiment === 'unknown' || a.aiAnalyzed
                      )
                    )
                  }
                >
                  查看待核实内容
                </Button>
                <Button
                  size='sm'
                  variant='outline'
                  onClick={() => openRows('全部分类与排除依据', view.visible)}
                >
                  查看分类与排除依据
                </Button>
              </div>
              <p className={s.note}>
                {data.aiStatus?.configured
                  ? `AI 分析：已配置专用模型；上次运行 ${data.aiStatus.lastRunAt ? date(data.aiStatus.lastRunAt) : '尚无'}。`
                  : 'AI 分析：尚未配置专用模型，页面刷新不会调用模型，也不会伪造分析结果。'}
              </p>
              {data.issues.map((issue) => (
                <p key={issue} className={s.note}>
                  {issue}
                </p>
              ))}
            </details>
          </Card>
        </div>
        <Sheet
          open={!!detail}
          onOpenChange={(open) => {
            if (!open) {
              setDetail(null);
              setPostId(null);
            }
          }}
        >
          <SheetContent
            className={cn(s.sheet, s.root)}
            style={{ width: 'min(var(--dashboard-sheet-width-lg), 100vw)', maxWidth: '100vw' }}
          >
            <SheetHeader>
              <SheetTitle>{currentPost ? '作品详情' : detail?.title}</SheetTitle>
              <SheetDescription>
                {target.name} · {platformName} · 原始内容与判断依据
              </SheetDescription>
            </SheetHeader>
            <div className={s.sheetBody}>
              {currentPost ? (
                <>
                  {detail?.rows.length ? (
                    <Button variant='ghost' size='sm' onClick={() => setPostId(null)}>
                      <Icons.chevronLeft />
                      返回分类列表
                    </Button>
                  ) : null}
                  <h2 className='mt-3 text-base font-semibold'>{currentPost.title}</h2>
                  <p className={s.meta}>
                    {currentPost.author} · {date(currentPost.publishedAt)} ·{' '}
                    {currentPost.promotion && currentPost.promotion !== 'none' && (
                      <Badge variant='outline'>
                        {currentPost.promotion === 'confirmed' ? '已确认合作' : '疑似合作待核实'} ·
                        排除第三方作品口碑
                      </Badge>
                    )}
                    {currentPost.account === 'official'
                      ? '官方账号'
                      : currentPost.account === 'external'
                        ? '外部作品'
                        : '账号归属待确认'}
                  </p>
                  <p className={s.original}>
                    <Highlight text={currentPost.text} keyword={target.keyword} />
                  </p>
                  <a
                    href={currentPost.url}
                    target='_blank'
                    rel='noopener noreferrer'
                    className='text-dashboard-accent-text inline-flex items-center gap-1 underline'
                  >
                    打开原始作品
                    <Icons.externalLink className='size-3' />
                  </a>
                  {(() => {
                    const snap = latestSnapshot(data, currentPost.id),
                      growth = dailyGrowth(data, currentPost.id),
                      track = data.tracking.find((t) => t.postId === currentPost.id),
                      plan = trackingPlan(data, currentPost.id);
                    return (
                      <Card className='my-4 p-4'>
                        <p>
                          最近快照点赞：{snap?.likes ?? '缺失'} · 最近快照评论：
                          {snap?.comments ?? '缺失'}
                        </p>
                        <p className={s.note}>
                          采集时间：{date(snap?.at ?? null)} ·{' '}
                          {growth
                            ? `日均新增点赞 ${growth.likes ?? '缺失'}`
                            : '每日增长待积累跨日快照'}
                        </p>
                        {data.snapshots
                          .filter((snap) => snap.postId === currentPost.id)
                          .map((snap) => (
                            <p className={s.note} key={snap.batch}>
                              {date(snap.at)}：点赞 {snap.likes ?? '缺失'} / 评论{' '}
                              {snap.comments ?? '缺失'}
                            </p>
                          ))}
                        <p className={s.note}>
                          首次发现：{date(track?.firstSeen ?? null)} · 普通追踪预留 5
                          天（首次为第1天）；本阶段未启动采集任务
                          <br />
                          {plan.continuous
                            ? `持续追踪：${plan.reasons.join('、')}`
                            : plan.active
                              ? `常规追踪至 ${date(plan.until)}`
                              : '常规追踪期已结束'}
                          {plan.needsDetailLookup && (
                            <>
                              <br />
                              待补充详情查询：零评论、未返回互动或尚无评论明细；不会自动发起查询。
                            </>
                          )}
                        </p>
                        {data.canManage && (
                          <Button
                            variant='outline'
                            size='sm'
                            disabled={update.isPending}
                            onClick={() =>
                              update.mutate({
                                action: 'track',
                                postId: currentPost.id,
                                continuous: !track?.continuous
                              })
                            }
                          >
                            {track?.continuous ? '取消持续追踪标记' : '标记持续追踪'}
                          </Button>
                        )}
                      </Card>
                    );
                  })()}
                  <h3 className='my-3 font-semibold'>作品分类</h3>
                  {data.assessments
                    .filter(
                      (a) => a.id === currentPost.id && a.kind === 'post' && a.brand === brand
                    )
                    .map(assessmentRow)}
                  <h3 className='my-3 font-semibold'>关联评论（仅本地已采集）</h3>
                  {data.comments
                    .filter((c) => c.postId === currentPost.id)
                    .map((c) =>
                      data.assessments.find(
                        (a) => a.id === c.id && a.kind === 'comment' && a.brand === brand
                      )
                    )
                    .filter((a): a is Assessment => !!a)
                    .map(assessmentRow)}
                  {data.comments.every((c) => c.postId !== currentPost.id) && (
                    <p className={s.note}>当前没有采集到此作品评论，不代表评论量为0。</p>
                  )}
                </>
              ) : (
                <>
                  <div className={s.titleRow}>
                    <span className={s.note}>{currentRows.length} 条记录</span>
                    <NativeSelect
                      aria-label='详情排序'
                      value={sort}
                      onChange={(e) => setSort(e.target.value)}
                    >
                      <NativeSelectOption value='new'>发布时间从新到旧</NativeSelectOption>
                      <NativeSelectOption value='old'>发布时间从旧到新</NativeSelectOption>
                    </NativeSelect>
                  </div>
                  {sorted.length ? sorted.map(assessmentRow) : <Empty>此分类下暂无有效记录</Empty>}
                </>
              )}
            </div>
          </SheetContent>
        </Sheet>
        <Sheet open={settings} onOpenChange={setSettings}>
          <SheetContent
            className={cn(s.sheet, s.root)}
            style={{ width: 'min(var(--dashboard-sheet-width-md), 100vw)', maxWidth: '100vw' }}
          >
            <SheetHeader>
              <SheetTitle>预警设置</SheetTitle>
              <SheetDescription>
                初始建议阈值，可由管理员调整；本阶段不发送外部通知
              </SheetDescription>
            </SheetHeader>
            <div className={s.sheetBody}>
              <RulesForm
                key={settings ? 'open' : 'closed'}
                data={data}
                save={async (rules) => {
                  await update.mutateAsync({ action: 'rules', rules });
                  toast.success('预警规则已保存');
                  setSettings(false);
                }}
              />
              <p className={s.note}>
                负面评论增长规则已预留配置，需至少两次完整分类快照后计算。当前不会使用作品总评论增长代替负面评论增长。
              </p>
            </div>
          </SheetContent>
        </Sheet>
      </PageContainer>
    </div>
  );
}
function RulesForm({
  data,
  save
}: {
  data: ReputationDataset;
  save: (rules: AlertRules) => Promise<void>;
}) {
  const form = useAppForm({
    defaultValues: data.rules,
    validators: {
      onSubmit: ({ value }) =>
        Object.entries(value).some(
          ([k, v]) =>
            k !== 'medicalFeedback' &&
            (!Number.isInteger(v) || Number(v) < 1 || Number(v) > 100000000)
        )
          ? '阈值须为1至1亿之间的整数'
          : undefined
    },
    onSubmit: async ({ value }) => save(value)
  });
  const fields = [
    ['positiveLikes', '正面作品累计点赞阈值'],
    ['positiveComments', '正面作品累计评论阈值'],
    ['positiveDailyLikes', '正面作品每日新增点赞阈值'],
    ['negativeLikes', '负面作品累计点赞阈值'],
    ['negativeComments', '负面作品累计评论阈值'],
    ['negativeDailyLikes', '负面作品每日新增点赞阈值'],
    ['negativeCommentGrowth', '负面评论增长阈值']
  ] as const;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void form.handleSubmit();
      }}
    >
      <fieldset disabled={!data.canManage}>
        <div className={s.formGrid}>
          {fields.map(([key, label]) => (
            <form.AppField key={key} name={key}>
              {(field) => (
                <field.TextField label={label} type='number' min={1} max={100000000} required />
              )}
            </form.AppField>
          ))}
        </div>
        <form.AppField name='medicalFeedback'>
          {(field) => (
            <field.SwitchField
              label='重点医疗服务反馈提醒'
              description='仅明确针对自身品牌的用户反馈触发，事实仍须核实'
            />
          )}
        </form.AppField>
      </fieldset>
      <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
        {(error) =>
          error ? (
            <p role='alert' className={skin.statusError}>
              {String(error)}
            </p>
          ) : null
        }
      </form.Subscribe>
      <p role='status' className={s.note}>
        {!data.canManage
          ? '仅管理员可以修改预警设置'
          : '所有正式提醒首先通过品牌归属判断；只有同日快照时，增长类规则不触发。'}
      </p>
      {data.canManage && (
        <form.AppForm>
          <form.SubmitButton>保存预警设置</form.SubmitButton>
        </form.AppForm>
      )}
    </form>
  );
}
