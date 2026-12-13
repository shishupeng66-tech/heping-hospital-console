import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReputationExports, textHash, exportTimestamp } from '../src/lib/reputation/import.ts';
import { reputationView, trackingPlan } from '../src/lib/reputation/aggregate.ts';
import { defaultRules } from '../src/lib/reputation/config.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openReputation, importDataset, readDataset } from '../src/lib/reputation/store.ts';
import type { ManualAnnotations, ExportSheet } from '../src/lib/reputation/import.ts';
import type { ReputationDataset } from '../src/features/reputation/api/types.ts';

const sheet = (row: Record<string, string>): ExportSheet => ({
  headers: Object.keys(row),
  rows: [row]
});
function input() {
  const work = {
    视频ID: '7582912345678901234',
    视频描述: '医院体验',
    达人UID: '1234567890123456789',
    达人昵称: 'test',
    发布时间: '2026-12-12 23:10:00',
    采集时间: '2026-12-13 23:59:00',
    视频链接: 'https://www.douyin.com/note/7582912345678901234?test=1',
    点赞量: '0',
    评论量: ''
  };
  const reply = {
    视频ID: work.视频ID,
    评论ID: '7582912345678901235',
    评论内容: '',
    评论时间: '2026-12-13 01:00:00',
    采集时间: work.采集时间,
    一级评论ID: '7582912345678901236',
    一级评论内容: '上下文',
    引用的评论ID: '',
    引用的评论内容: '',
    视频点赞量: '0',
    视频评论量: ''
  };
  const manual: ManualAnnotations = {
    accounts: [{ id: work.达人UID, status: 'external', platform: 'douyin' }],
    assessments: []
  };
  for (const brand of ['hospital', 'professor'] as const) {
    manual.assessments.push({
      id: work.视频ID,
      brand,
      kind: 'post',
      sentiment: 'neutral',
      target: brand,
      reason: '本地测试依据',
      evidence: '医院体验',
      mixed: false,
      medical: false,
      status: '待核实',
      excluded: false,
      sourceHash: textHash(work.视频描述 + work.视频描述)
    });
    manual.assessments.push({
      id: reply.评论ID,
      brand,
      kind: 'comment',
      sentiment: 'irrelevant',
      target: 'unknown',
      reason: '空评论',
      evidence: '',
      mixed: false,
      medical: false,
      status: '待核实',
      excluded: true,
      sourceHash: textHash(''),
      contextHash: textHash(['', reply.一级评论内容, '', work.视频描述, work.视频描述].join('\n'))
    });
  }
  return { works: sheet(work), replies: sheet(reply), manual };
}
function parse(f = input()) {
  return parseReputationExports('douyin', f.works, f.replies, f.manual);
}
test('保留19位ID、图文链接、北京时间、空值和明确0，不把上下文复制为评论', () => {
  const { value, report } = parse();
  assert.equal(value.posts[0].id, '7582912345678901234');
  assert.equal(value.posts[0].url, 'https://www.douyin.com/note/7582912345678901234');
  assert.equal(value.snapshots[0].likes, 0);
  assert.equal(value.snapshots[0].comments, null);
  assert.equal(value.posts[0].publishedAt, '2026-12-12T15:10:00.000Z');
  assert.equal(report.emptyComments, 1);
  assert.equal(value.comments.length, 1);
  assert.equal(value.comments[0].text, '');
  assert.equal(value.comments[0].parentId, '7582912345678901236');
});
test('拒绝科学计数ID、重复ID、失联评论、失真证据和过期上下文', () => {
  let f = input();
  f.works.rows[0].视频ID = '7.5829123456789E+18';
  assert.throws(() => parse(f), /ID/);
  f = input();
  f.works.rows.push(f.works.rows[0]);
  assert.throws(() => parse(f), /重复/);
  f = input();
  f.replies.rows[0].视频ID = '999';
  assert.throws(() => parse(f), /缺失/);
  f = input();
  f.manual.assessments[0].evidence = '不存在';
  assert.throws(() => parse(f), /证据/);
  f = input();
  f.replies.rows[0].一级评论内容 = '不同医院';
  assert.throws(() => parse(f), /上下文/);
  f = input();
  f.replies.rows[0].评论内容 = '修改了';
  assert.throws(() => parse(f), /原文/);
  assert.throws(() => exportTimestamp('2026-02-30 00:00:00'), /越界/);
});
test('同批快照冲突拒绝；合作作品不得进入分母', () => {
  const f = input();
  f.replies.rows.push({ ...f.replies.rows[0], 评论ID: '7582912345678901237', 视频点赞量: '99' });
  assert.throws(() => parse(f), /冲突/);
  const promotion = input();
  promotion.manual.accounts[0].promotion = 'suspected';
  assert.throws(() => parse(promotion), /合作/);
});
test('发现当天计为第1天；零评论和缺失互动保留详情查询标记', () => {
  const { value } = parse();
  const d: ReputationDataset = {
    ...value,
    asOf: '2026-12-18T00:00:00Z',
    rules: defaultRules,
    canManage: true
  };
  let plan = trackingPlan(d, d.posts[0].id);
  assert.equal(plan.until, '2026-12-17T16:00:00.000Z');
  assert.equal(plan.active, false);
  assert.equal(plan.needsDetailLookup, true);
  assert.equal(trackingPlan(d, d.posts[0].id, '2026-12-17T15:59:59Z').active, true);
  d.tracking[0].continuous = true;
  plan = trackingPlan(d, d.posts[0].id);
  assert.equal(plan.continuous, true);
  assert.equal(plan.active, true);
});
test('官方作品不统计但其有效第三方评论可以统计；同行负面和剪辑好评不混入', () => {
  const { value } = parse();
  const d: ReputationDataset = {
    ...value,
    asOf: '2026-12-13T16:00:00Z',
    rules: defaultRules,
    canManage: true
  };
  d.posts[0].account = 'official';
  const comment = d.assessments.find((a) => a.kind === 'comment' && a.brand === 'hospital')!;
  Object.assign(comment, { excluded: false, sentiment: 'positive' });
  assert.equal(reputationView(d, 'hospital', 'douyin', 0, d.asOf).postStats.total, 0);
  assert.equal(reputationView(d, 'hospital', 'douyin', 0, d.asOf).commentStats.positive, 1);
  Object.assign(comment, { excluded: true, sentiment: 'negative', exclusionCode: 'other-brand' });
  assert.equal(reputationView(d, 'hospital', 'douyin', 0, d.asOf).commentStats.total, 0);
  Object.assign(comment, { sentiment: 'positive', exclusionCode: 'filming-praise' });
  assert.equal(reputationView(d, 'hospital', 'douyin', 0, d.asOf).commentStats.total, 0);
});
test('导入事务失败完整回滚，沿用原表结构，旧数据缺少新可选字段仍可读取', () => {
  const folder = mkdtempSync(join(tmpdir(), 'rep-import-'));
  const db = openReputation(join(folder, 'test.sqlite'));
  try {
    const { value } = parse();
    const schema = JSON.stringify(
      db.prepare('SELECT name,sql FROM sqlite_master ORDER BY name').all()
    );
    assert.throws(
      () =>
        db.transaction(() => {
          importDataset(db, value, []);
          throw new Error('模拟导入提交失败');
        })(),
      /模拟/
    );
    assert.equal(readDataset(db).posts.length, 0);
    for (const post of value.posts) {
      delete post.promotion;
      delete post.titleSource;
    }
    importDataset(db, value, []);
    assert.equal(readDataset(db).posts.length, 1);
    assert.deepEqual(readDataset(db).imports, {});
    assert.equal(
      JSON.stringify(db.prepare('SELECT name,sql FROM sqlite_master ORDER BY name').all()),
      schema
    );
  } finally {
    db.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
