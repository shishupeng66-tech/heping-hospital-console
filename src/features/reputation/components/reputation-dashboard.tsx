'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSuspenseQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import PageContainer from '@/components/layout/page-container';
import { Card } from '@/components/ui/card';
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
import { reputationView, latestSnapshot, dailyGrowth } from '@/lib/reputation/aggregate';
import { reputationQueries, reputationMutations } from '../api/queries';
import type {
  Platform,
  Brand,
  Assessment,
  ReputationDataset,
  AlertRules,
  ReviewStatus
} from '../api/types';
import skin from '@/components/dashboard/dashboard-visuals.module.css';
import s from './reputation-dashboard.module.css';
const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : '—');
const date = (v: string | null) =>
  v ? new Date(v).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) : '未提供';
const shortDate = (v: string | null) => (v ? date(v).split(' ')[0] : '日期缺失');
const tones = ['positive', 'neutral', 'negative'] as const;
/* Review progress is a status, not a sentiment: pending work is a warning,
   finished work is a success. Colours come from the shared status tokens. */
const statusTone = (v: ReviewStatus) =>
  v === '待关注' || v === '待核实' ? skin.statusWarning : skin.statusSuccess;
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
  const update = useMutation({
    ...reputationMutations.update(),
    onError: (e) => toast.error(e.message),
    onSettled: () => cache.invalidateQueries({ queryKey: ['reputation-v1'] })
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
  const allPending = view.visible.filter(
    (a) =>
      !a.excluded &&
      (a.sentiment === 'pending' || (a.sentiment === 'negative' && a.status === '待核实'))
  );
  const openRows = (title: string, rows: Assessment[]) => {
    setPostId(null);
    setDetail({ title, rows });
  };
  const openPost = (id: string) => {
    setPostId(id);
    if (!detail) setDetail({ title: '作品详情', rows: [] });
  };
  const stats = [
    {
      title: '有效外部作品数',
      value: view.works.length ? String(view.works.length) : '—',
      note: `${view.works.length} 篇有效外部作品 · 排除官方账号`,
      rows: view.works
    },
    {
      title: '作品正面评价率',
      value: pct(view.postStats.positive, view.postStats.total),
      note: `${view.postStats.positive} / ${view.postStats.total} 篇有效外部作品`,
      rows: view.works.filter((a) => a.sentiment === 'positive')
    },
    {
      title: '评论正面评价率',
      value: pct(view.commentStats.positive, view.commentStats.total),
      note: `${view.commentStats.positive} / ${view.commentStats.total} 条有效品牌评论`,
      rows: view.replies.filter((a) => a.sentiment === 'positive')
    },
    {
      title: '待核实品牌反馈数',
      value: platform === 'xiaohongshu' ? String(allPending.length) : '—',
      note: '含待核实用户反馈 · 不代表已确认事实',
      rows: allPending
    }
  ];
  const currentPost = postId ? data.posts.find((p) => p.id === postId) : undefined;
  const at = (a: Assessment) =>
    a.kind === 'post' ? view.posts.get(a.id)?.publishedAt : view.comments.get(a.id)?.publishedAt;
  const sorted = [...(detail?.rows ?? [])].toSorted((a, b) => {
    return (sort === 'new' ? -1 : 1) * (at(a) || '').localeCompare(at(b) || '');
  });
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
          <p className={s.original}>
            <Highlight text={c?.text ?? p.text} keyword={target.keyword} />
          </p>
          <div className={s.meta}>
            {a.kind === 'post' ? p.author : '外部用户（不展示身份）'} ·{' '}
            {date(c?.publishedAt ?? p.publishedAt)} · 评价对象：{a.target}
          </div>
          <div className={s.evidence}>
            <strong>判断依据：</strong>
            {a.reason}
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
                className='text-primary underline'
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
            <Button variant='outline' size='sm' onClick={() => setSettings(true)}>
              <Icons.settings />
              预警设置
            </Button>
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
            </div>
            <Badge variant='outline'>本地测试样本</Badge>
          </div>
          <div className={s.meta}>
            <span>检测关键词：{target.keyword}</span>
            <span>数据更新：{platform === 'xiaohongshu' ? date(data.importedAt) : '待接入'}</span>
            <span>按发布时间筛选（北京时间）</span>
            <span>仅本地解析 · 无自动采集 · 无模型调用</span>
          </div>
          <div className={s.metrics}>
            {stats.map((k) => (
              <Card key={k.title} className={skin.metric}>
                <div className='text-muted-foreground text-xs'>{k.title}</div>
                <button
                  className={cn(skin.metricValue, 'cursor-pointer text-left')}
                  aria-label={`查看${k.title}`}
                  onClick={() => openRows(k.title, k.rows)}
                >
                  {k.value}
                </button>
                <p className={skin.metricNote}>{k.note}</p>
              </Card>
            ))}
          </div>
          <div className={s.pair}>
            {[
              ['外部作品口碑', view.postStats, view.works, 'post'],
              ['评论区品牌口碑', view.commentStats, view.replies, 'comment']
            ].map(([title, raw, rows, key]) => {
              const stat = raw as typeof view.postStats,
                items = rows as Assessment[];
              let offset = 0;
              return (
                <Card className={skin.panel} key={key as string}>
                  <div className={s.titleRow}>
                    <h2 className={skin.panelTitle}>{title as string}</h2>
                    <Badge variant='outline'>
                      {stat.total} {key === 'post' ? '篇' : '条'}有效样本
                    </Badge>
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
                          <strong>{pct(stat.positive, stat.total)}</strong>
                          <small>正面评价率</small>
                        </div>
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
                    </div>
                  ) : (
                    <Empty>
                      {platform === 'xiaohongshu'
                        ? '当前品牌及时间范围暂无有效评价'
                        : '平台尚未提供样本，等待正式接入'}
                    </Empty>
                  )}
                  <p className={s.note}>
                    {key === 'post'
                      ? '仅统计明确涉及本品牌的非官方作品'
                      : '结合原文及回复上下文确认品牌；排除官方回复、广告与无关评价'}
                  </p>
                </Card>
              );
            })}
          </div>
          <div className={s.titleRow}>
            <h2 className={skin.panelTitle}>重点品牌动态</h2>
            <Button
              variant='outline'
              size='sm'
              aria-pressed={historical}
              onClick={() => setHistorical(!historical)}
            >
              {historical ? '返回近30天正式榜单' : '查看历史样本预览'}
            </Button>
          </div>
          <div className={s.pair}>
            {(['positive', 'negative'] as const).map((t) => {
              const ranked = view.ranked(t, historical);
              return (
                <Card key={t} className={skin.panel}>
                  <div className={s.titleRow}>
                    <h2 className={cn(skin.panelTitle, s[t])}>
                      {t === 'positive' ? '正向' : '负面'}热门作品 TOP3
                    </h2>
                    <Badge variant='outline'>{historical ? '历史样本预览' : '近30天榜单'}</Badge>
                  </div>
                  {ranked.length ? (
                    ranked.map((a, i) => {
                      const p = view.posts.get(a.id)!;
                      const live = data.assessments.find(
                        (x) => x.id === a.id && x.kind === 'post' && x.brand === brand
                      )!;
                      return (
                        <article className={s.record} key={a.id}>
                          <span className={s.rank}>{i + 1}</span>
                          <div className={s.recordBody}>
                            <h3>{p.title}</h3>
                            <div className={s.meta}>
                              {p.author} · {shortDate(p.publishedAt)}
                            </div>
                            <p>
                              <Highlight text={a.evidence} keyword={target.keyword} />
                            </p>
                            <div className={s.titleRow}>
                              {statusControl(live)}
                              <Button variant='ghost' size='sm' onClick={() => openPost(p.id)}>
                                查看详情
                                <Icons.chevronRight />
                              </Button>
                            </div>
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
                </Card>
              );
            })}
          </div>
          <Card className={skin.panel}>
            <div className={s.titleRow}>
              <h2 className={skin.panelTitle}>舆情预警中心</h2>
              <span className={s.note}>正向传播提醒与负面用户反馈 · 仅本地展示</span>
            </div>
            {view.alerts.length ? (
              view.alerts.map((alert) => {
                const a = alert.assessment;
                return (
                  <article className={s.record} key={alert.id}>
                    <Icons.warning
                      className={cn(
                        'mt-1 size-4 shrink-0',
                        alert.type === 'negative' ? s.negative : s.positive
                      )}
                    />
                    <div className={s.recordBody}>
                      <div className={s.titleRow}>
                        <Badge
                          variant='outline'
                          className={alert.type === 'negative' ? s.negative : s.positive}
                        >
                          {alert.type === 'negative' ? '负面用户反馈' : '正向传播提醒'}
                        </Badge>
                        {statusControl(a)}
                      </div>
                      <p>{alert.text}</p>
                      <div className={s.meta}>
                        {platformName} · {alert.post.title} · 发现：{date(alert.foundAt)}
                      </div>
                      <p className={s.note}>触发原因：{alert.reasons.join('；')}</p>
                      <Button variant='outline' size='sm' onClick={() => openRows('预警详情', [a])}>
                        查看详情
                      </Button>
                    </div>
                  </article>
                );
              })
            ) : (
              <Empty>尚无满足规则的正式品牌预警</Empty>
            )}
            <p className={s.note}>
              医疗服务反馈均为原作者说法，未经事实核实。标记“已核实”仅记录处理进度，不自动改变情感分类或认定违规事实。
            </p>
          </Card>
          <Card className={skin.panel}>
            <details className={s.audit}>
              <summary>人工核实与统计校验</summary>
              <p className={s.note}>
                本平台原始作品 {data.posts.filter((p) => p.platform === platform).length}{' '}
                篇；原始评论 {data.comments.filter((c) => view.posts.has(c.postId)).length}{' '}
                条。采集数量不等于有效口碑数量。
              </p>
              <div className={s.toolbar}>
                <Button
                  size='sm'
                  variant='outline'
                  onClick={() =>
                    openRows(
                      '人工核实列表',
                      view.visible.filter(
                        (a) => a.sentiment === 'pending' || a.sentiment === 'unknown'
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
          <SheetContent className={cn(s.sheet, s.root)}>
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
                    className='text-primary inline-flex items-center gap-1 underline'
                  >
                    打开原始作品
                    <Icons.externalLink className='size-3' />
                  </a>
                  {(() => {
                    const snap = latestSnapshot(data, currentPost.id),
                      growth = dailyGrowth(data, currentPost.id),
                      track = data.tracking.find((t) => t.postId === currentPost.id);
                    return (
                      <Card className='my-4 p-4'>
                        <p>
                          当前点赞：{snap?.likes ?? '缺失'} · 当前评论：{snap?.comments ?? '缺失'}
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
          <SheetContent className={cn(s.sheet, s.root)}>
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
