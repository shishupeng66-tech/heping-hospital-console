import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { reputationView, dailyGrowth } from '../src/lib/reputation/aggregate.ts';
import { defaultRules } from '../src/lib/reputation/config.ts';
import {
  openReputation,
  importDataset,
  readDataset,
  mutateDataset
} from '../src/lib/reputation/store.ts';
import type { ReputationDataset, Assessment } from '../src/features/reputation/api/types.ts';
const now = '2026-12-13T04:00:00Z';
function fixture(): ReputationDataset {
  const a = (
    id: string,
    sentiment: Assessment['sentiment'],
    extra: Partial<Assessment> = {}
  ): Assessment => ({
    id,
    kind: 'post',
    brand: 'hospital',
    sentiment,
    reason: 'test',
    evidence: 'test',
    target: 'hospital',
    mixed: false,
    medical: false,
    status: '待关注',
    excluded: false,
    ...extra
  });
  return {
    asOf: now,
    posts: ['a', 'b', 'c', 'd'].map((id, i) => ({
      id,
      platform: 'xiaohongshu',
      title: 'test',
      text: 'test',
      author: 'test',
      authorId: id,
      account: i === 2 ? 'official' : 'external',
      url: 'https://www.xiaohongshu.com/explore/' + id,
      publishedAt: i === 1 ? '2025-12-01T00:00:00Z' : '2026-12-12T00:00:00Z'
    })),
    comments: [
      {
        id: 'r',
        postId: 'a',
        text: 'test',
        publishedAt: '2026-12-12T00:00:00Z',
        parentId: 'parent',
        parentText: 'not a second comment',
        quoteId: 'quote',
        quoteText: 'also not a second comment'
      }
    ],
    assessments: [
      a('a', 'positive'),
      a('b', 'neutral'),
      a('c', 'positive'),
      a('d', 'negative', { excluded: true }),
      a('r', 'negative', { kind: 'comment', medical: true, status: '待核实' }),
      a('a', 'irrelevant', { brand: 'professor' })
    ],
    snapshots: [
      { postId: 'a', batch: 'one', at: '2026-12-13T02:00:00Z', likes: 500, comments: 10 }
    ],
    tracking: [{ postId: 'a', firstSeen: now, days: 5, continuous: false }],
    rules: { ...defaultRules },
    canManage: false,
    importedAt: now,
    issues: []
  };
}
test('真实分类分母、官方排除、高热排除与品牌独立', () => {
  const d = fixture(),
    v = reputationView(d, 'hospital', 'xiaohongshu', 0, now);
  assert.equal(v.postStats.total, 2);
  assert.equal(v.postStats.positive, 1);
  assert.equal(v.postStats.neutral, 1);
  assert.equal(v.postStats.negative, 0);
  assert.equal(v.commentStats.total, 1);
  assert.equal(v.commentStats.negative, 1);
  assert.equal(reputationView(d, 'professor', 'xiaohongshu', 0, now).postStats.total, 0);
  assert.equal(reputationView(d, 'hospital', 'douyin', 0, now).visible.length, 0);
});
test('日期筛选基于作品或评论自己的发布日期，排名30天独立于历史预览', () => {
  const d = fixture();
  assert.equal(reputationView(d, 'hospital', 'xiaohongshu', 7, now).postStats.total, 1);
  const v = reputationView(d, 'hospital', 'xiaohongshu', 0, now);
  assert.equal(v.ranked('neutral', false).length, 0);
  assert.equal(v.ranked('neutral', true).length, 0);
});
test('同日快照不能作每日增长；缺失不是0', () => {
  const d = fixture();
  assert.equal(dailyGrowth(d, 'a'), null);
  d.snapshots.push({
    postId: 'a',
    batch: 'two',
    at: '2026-12-13T03:00:00Z',
    likes: 600,
    comments: 10
  });
  assert.equal(dailyGrowth(d, 'a'), null);
  d.snapshots.push({
    postId: 'a',
    batch: 'old',
    at: '2026-12-12T02:00:00Z',
    likes: null,
    comments: 5
  });
  assert.equal(dailyGrowth(d, 'a')!.likes, null);
  assert.equal(dailyGrowth(d, 'a')!.comments, 5 / (25 / 24));
});
test('预警真实使用阈值；负面混合反馈独立，官方及排除记录不能报警', () => {
  const d = fixture();
  let alerts = reputationView(d, 'hospital', 'xiaohongshu', 0, now).alerts;
  assert.equal(alerts.length, 2);
  assert.ok(alerts.some((a) => a.type === 'negative'));
  d.rules.positiveLikes = 501;
  alerts = reputationView(d, 'hospital', 'xiaohongshu', 0, now).alerts;
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].assessment.id, 'r');
});
test('事务持久化、重导入去重、审核状态与追踪周期不被覆盖', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rep-test-'));
  try {
    const path = join(dir, 'db.sqlite'),
      d = fixture();
    let db = openReputation(path);
    importDataset(db, d, []);
    mutateDataset(
      db,
      { action: 'status', id: 'r', kind: 'comment', brand: 'hospital', status: '已处理' },
      'test'
    );
    mutateDataset(db, { action: 'track', postId: 'a', continuous: true }, 'test');
    mutateDataset(db, { action: 'rules', rules: { ...defaultRules, positiveLikes: 999 } }, 'test');
    importDataset(
      db,
      { ...d, tracking: [{ ...d.tracking[0], firstSeen: '2027-01-01T00:00:00Z' }] },
      []
    );
    db.close();
    db = openReputation(path);
    const after = readDataset(db);
    assert.equal(after.comments.length, 1);
    assert.equal(after.snapshots.length, 1);
    assert.equal(after.assessments.find((a) => a.id === 'r')!.status, '已处理');
    assert.equal(after.tracking[0].continuous, true);
    assert.equal(after.tracking[0].firstSeen, now);
    assert.equal(after.rules.positiveLikes, 999);
    assert.ok(
      (db.prepare('select count(*) n from reputation_alerts').get() as { n: number }).n > 0
    );
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('年月日独立筛选及北京时间跨日边界', async () => {
  const { matchesCalendar } = await import('../src/lib/reputation/aggregate.ts');
  assert.equal(matchesCalendar('2026-12-12T17:00:00Z', { year: 2026, month: 12, day: 13 }), true);
  assert.equal(matchesCalendar('2026-12-12T15:59:59Z', { year: 2026, month: 12, day: 13 }), false);
  assert.equal(matchesCalendar(null, { year: 2026, month: 0, day: 0 }), false);
  assert.equal(matchesCalendar(null, { year: 0, month: 0, day: 0 }), true);
  const d = fixture();
  assert.equal(
    reputationView(d, 'hospital', 'xiaohongshu', 0, now, { year: 2025, month: 12, day: 1 }).works
      .length,
    1
  );
  assert.equal(
    reputationView(d, 'hospital', 'xiaohongshu', 0, now, { year: 2026, month: 12, day: 12 }).replies
      .length,
    1
  );
  assert.equal(
    reputationView(d, 'hospital', 'xiaohongshu', 0, now, { year: 2026, month: 1, day: 0 }).visible
      .length,
    0
  );
});
