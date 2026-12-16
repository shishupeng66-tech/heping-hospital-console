import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { buildOverview } from '../src/features/overview/api/aggregate.ts';
import type {
  ActivityDashboardData,
  ParsedActivities,
  ActivityRecord
} from '../src/features/activities/api/types.ts';
import type { BrandDataset } from '../src/features/brand-influence/api/types.ts';
import type { ReputationDataset } from '../src/features/reputation/api/types.ts';
const row = (
  id: string,
  day: string | null,
  revenue: number | null,
  budget: number | null
): ActivityRecord => ({
  id,
  row: Number(id),
  year: 2026,
  month: day ? Number(day.slice(5, 7)) : null,
  monthRaw: null,
  monthBasis: 'date',
  department: '学科A',
  departmentRaw: null,
  theme: `活动${id}`,
  dateRaw: day,
  dateStart: day,
  dateEnd: day,
  dateLabel: day ?? '',
  budget,
  participation: null,
  conversion: 2,
  revenue,
  formulas: {},
  raw: {},
  issues: []
});
const parsed = (activities: ActivityRecord[]): ParsedActivities => ({
  year: 2026,
  hospital: '',
  annual: [{ metric: 'revenue', label: '', raw: 1, target: 10000, unit: '元', cell: '' }],
  monthly: [],
  activities,
  issues: [],
  moneyTargetUnit: 'wan-yuan',
  sourceRange: '',
  parserVersion: 1
});
const activity = (value: ParsedActivities): ActivityDashboardData =>
  ({ parsed: value }) as ActivityDashboardData;
const now = '2026-12-14T16:10:00Z'; // Beijing Dec 15.
test('活动日周期按北京时间及开始日期，年度保留无日期记录；不伪造同期增长与日目标', () => {
  const data = buildOverview(
    activity(
      parsed([
        row('1', '2026-12-09', 1000, 100),
        row('2', '2026-12-15', 2000, null),
        row('3', '2026-12-08', 3000, 200),
        row('4', null, null, 30)
      ])
    ),
    null,
    null,
    now
  );
  assert.equal(data.periods['7d'].revenue, 3000);
  assert.equal(data.periods['7d'].count, 2);
  assert.equal(data.periods['7d'].start, '2026-12-09');
  assert.equal(data.periods['12m'].revenue, 6000);
  assert.equal(data.periods['12m'].count, 4);
  assert.equal(data.periods['12m'].target, 10000);
  assert.equal(data.periods['12m'].completion, 60);
  assert.equal(data.periods['7d'].target, null);
  assert.equal(data.periods['7d'].completion, null);
  assert.equal(data.periods['7d'].delta, null);
  assert.equal(data.periods['12m'].budgetMissing, 1);
});
test('缺失数据、目标及零分母保持缺失；空源表不能假装有效金额为零', () => {
  const missing = buildOverview(null, null, null, now);
  assert.equal(missing.periods['12m'].count, null);
  assert.equal(missing.geo.rate, null);
  assert.ok(missing.reputation.rows.every((r) => r.positive === null));
  const p = parsed([]);
  p.annual = [];
  const empty = buildOverview(activity(p), null, null, now);
  assert.equal(empty.periods['12m'].revenue, null);
  assert.equal(empty.periods['12m'].target, null);
  assert.equal(empty.periods['12m'].completion, null);
});
test('GEO只选择医院最新有效监测日，辅助维度命中不计正文提及', () => {
  const analyses = {
    hospital: {
      answer: { count: 1 },
      queries: { count: 10 },
      sources: { count: 0 },
      process: { count: 0 },
      recommendation: 'none',
      sentiment: 'unknown',
      impressions: []
    }
  };
  const samples = [
    {
      id: 'old',
      target: 'hospital',
      valid: true,
      date: '2026-12-10',
      platform: 'test',
      analyses,
      peers: [],
      sources: []
    },
    {
      id: 'a',
      target: 'hospital',
      valid: true,
      date: '2026-12-12',
      platform: 'test',
      analyses,
      peers: [],
      sources: []
    },
    {
      id: 'b',
      target: 'hospital',
      valid: true,
      date: '2026-12-12',
      platform: 'test',
      analyses: { hospital: { ...analyses.hospital, answer: { count: 0 } } },
      peers: [],
      sources: []
    },
    { id: 'failed', target: 'hospital', valid: false, date: '2026-12-14' },
    {
      id: 'direct',
      target: 'hospital',
      valid: true,
      date: '2026-12-16',
      geo: { questionCategory: 'direct_evaluation' }
    },
    { id: 'other', target: 'professor', valid: true, date: '2026-12-15' }
  ];
  const b = {
    version: 1,
    samples,
    platforms: [],
    targets: [{ id: 'hospital', name: '和平眼科' }]
  } as unknown as BrandDataset;
  const data = buildOverview(null, b, null, now);
  assert.equal(data.geo.date, '2026-12-12');
  assert.equal(data.geo.valid, 2);
  assert.equal(data.geo.mention, 1);
  assert.equal(data.geo.rate, 50);
});
test('口碑复用有效分类与官方排除；过期报警不复活，未接入平台不伪造零', () => {
  const posts = [
    { id: 'a', platform: 'xiaohongshu', account: 'external', publishedAt: '2026-12-01' },
    { id: 'official', platform: 'xiaohongshu', account: 'official', publishedAt: '2026-12-01' }
  ];
  const assessments = [
    {
      id: 'a',
      kind: 'post',
      brand: 'hospital',
      sentiment: 'neutral',
      excluded: false,
      status: '待关注'
    },
    {
      id: 'official',
      kind: 'post',
      brand: 'hospital',
      sentiment: 'positive',
      excluded: false,
      status: '待关注'
    },
    { id: 'a', kind: 'comment', brand: 'hospital', sentiment: 'pending', excluded: false }
  ];
  const rep = {
    posts,
    comments: [],
    assessments,
    snapshots: [],
    tracking: [],
    rules: {},
    alertHistory: [{ id: 'hospital:post:a', superseded: true }],
    imports: {},
    asOf: now
  } as unknown as ReputationDataset;
  const result = buildOverview(null, null, rep, now);
  assert.equal(result.reputation.rows[0].neutral, 1);
  assert.equal(result.reputation.rows[0].positive, 0);
  assert.equal(result.reputation.rows[2].neutral, null);
  assert.equal(result.reputation.alerts.length, 0);
});
const grid = (s: string) =>
  s
    .slice(s.indexOf("<div className='grid grid-cols-1 gap-4"), s.lastIndexOf('</PageContainer>'))
    .match(
      /className='[^']*'|<KpiTile[^>]*>|<GoalTile[^>]*>|<ChannelsTile[^>]*>|<ActivityTile[^>]*>|<TopProductsTile[^>]*>|\{(?:area_stats|pie_stats|bar_stats|sales)\}/g
    );

test('总览原网格、列跨度、11个卡片位置及卡片/图表尺寸样式不变', () => {
  const file = 'src/app/dashboard/overview/layout.tsx';
  const base = execFileSync('git', ['show', `b122e8f:${file}`], { encoding: 'utf8' }),
    current = readFileSync(file, 'utf8');
  assert.deepEqual(grid(current), grid(base));
  for (const name of ['area-graph', 'bar-graph', 'pie-graph', 'recent-sales', 'overview-tiles']) {
    const path = `src/features/overview/components/${name}.tsx`,
      old = execFileSync('git', ['show', `b122e8f:${path}`], { encoding: 'utf8' }),
      next = readFileSync(path, 'utf8');
    assert.deepEqual(next.match(/className='[^']*'/g), old.match(/className='[^']*'/g), name);
  }
});
