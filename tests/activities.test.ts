import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { parseActivities, parseActivityDate, parseNumber } from '../src/lib/activities/parser.ts';
import { openActivityStore, SYNC_INTERVAL_MS } from '../src/lib/activities/store.ts';
import { syncActivities } from '../src/lib/activities/sync.ts';
import {
  readActivitySnapshot,
  DOCUMENT_ID,
  SHEET_ID,
  type ReadClient
} from '../src/lib/activities/tencent.ts';
import { aggregateActivities } from '../src/features/activities/api/aggregate.ts';
import type { RawSnapshot, RawCell } from '../src/features/activities/api/types.ts';
// Synthetic parser unit cases only. Dashboard screenshots and the live acceptance
// journey use the real, private Tencent snapshot; never these records.
function fixture(): RawSnapshot {
  const cells: RawCell[] = [];
  const add = (row: number, col: number, value: string | number, formula?: string) =>
    cells.push({
      row,
      col,
      value_type: typeof value === 'number' ? 'NUMBER' : 'STRING',
      ...(typeof value === 'number' ? { number_value: value } : { string_value: value }),
      formula
    });
  add(0, 0, '医院名称');
  add(0, 1, '单元测试');
  add(1, 0, '2026年');
  add(1, 1, '合计');
  for (let m = 1; m <= 12; m++) add(1, m + 1, `${m}月`);
  for (const [r, label, n] of [
    [2, '活动场次', 90],
    [3, '活动总业绩', 2500],
    [4, '原创作品', 560],
    [5, '媒体曝光次', 720]
  ] as const) {
    add(r, 0, label);
    add(r, 1, n);
  }
  add(2, 2, '3，2');
  add(3, 2, '200，100000');
  add(4, 4, 50126);
  add(2, 13, 6);
  for (const [c, label] of [
    '月份',
    '科室',
    '主题',
    '日期',
    '预算',
    '参与',
    '转化',
    '业绩'
  ].entries())
    add(8, c, label);
  add(9, 0, '1月');
  add(9, 1, '视光科');
  add(9, 2, '单元测试活动一');
  add(9, 3, 46043);
  add(9, 4, 0);
  add(9, 5, 100);
  add(9, 6, 5);
  add(9, 7, 100000, '=5*20000');
  add(10, 0, '1月');
  add(10, 1, '视光活动');
  add(10, 2, '单元测试活动二');
  add(10, 3, '1.08-2.28');
  add(10, 5, 200);
  add(10, 6, 0);
  add(10, 7, 0);
  add(11, 1, '品牌\n网络');
  add(11, 2, '单元测试活动三');
  add(11, 3, '2026/7/1');
  add(11, 4, 12.34);
  add(11, 6, 1);
  add(11, 7, 12345);
  return {
    fileId: DOCUMENT_ID,
    sheetId: SHEET_ID,
    sheetName: '26活动',
    fetchedAt: '2026-01-01T00:00:00.000Z',
    rows: 14,
    cols: 14,
    cells,
    styles: [],
    merges: ['s65pkk$C1:N1'],
    verification: {
      requestedCells: 196,
      returnedCells: cells.length,
      emptyCells: 196 - cells.length,
      formulaCells: 1,
      sheetNameVerified: true
    }
  };
}
function database() {
  const dir = mkdtempSync(join(tmpdir(), 'heping-activity-unit-'));
  const path = join(dir, 'activities.sqlite');
  const store = openActivityStore(path);
  return {
    store,
    path,
    cleanup() {
      store.db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}
const parse = (r = fixture()) => parseActivities(r, { revenueTargetUnit: 'wan-yuan' });
test('目标万元转换、公式结果、0与缺失分别保留', () => {
  const p = parse();
  assert.equal(p.annual.find((g) => g.metric === 'revenue')?.target, 25000000);
  assert.equal(p.monthly.find((m) => m.metric === 'revenue' && m.month === 1)?.target, 2000000);
  assert.equal(p.activities[0].revenue, 100000);
  assert.equal(p.activities[0].formulas.revenue, '=5*20000');
  assert.equal(p.activities[0].budget, 0);
  assert.equal(p.activities[1].budget, null);
  assert.equal(parseNumber('1,200.50元'), 1200.5);
  assert.equal(parseNumber('1.5万'), 15000);
});
test('缺分隔符不猜测拆分；单值目标不当作实际', () => {
  const p = parse();
  const ambiguous = p.monthly.find((m) => m.cell === 'E5')!;
  assert.equal(ambiguous.raw, 50126);
  assert.equal(ambiguous.status, 'ambiguous');
  assert.equal(ambiguous.actual, null);
  assert.equal(ambiguous.target, null);
  const december = p.monthly.find((m) => m.metric === 'count' && m.month === 12)!;
  assert.equal(december.target, 6);
  assert.equal(december.actual, null);
});
test('日期序号、数值短日期和跨年区间解析，原值保留', () => {
  assert.equal(parseActivityDate(46043, 2026, 1).start, '2026-01-21');
  assert.equal(parseActivityDate(3.2, 2026, 3).start, '2026-03-02');
  assert.deepEqual(parseActivityDate('12.22-1.03', 2026, 1), {
    start: '2025-12-22',
    end: '2026-01-03',
    label: '2025-12-22 — 2026-01-03'
  });
  assert.equal(parseActivityDate('2026/5/1至5月5日', 2026, 5).end, '2026-05-05');
  assert.equal(parseActivityDate('3.13-14', 2026, 3).end, '2026-03-14');
  assert.equal(parseActivityDate('6.31', 2026, 6).start, null);
  assert.equal(parse().activities[0].dateRaw, 46043);
});
test('科室别名不丢原值，联合科室不重复计数，缺月份只按明确日期推导', () => {
  const p = parse();
  assert.equal(p.activities[0].department, '视光');
  assert.equal(p.activities[0].departmentRaw, '视光科');
  assert.equal(p.activities[2].department, '品牌 / 网络');
  assert.equal(p.activities[2].month, 7);
  assert.equal(p.activities[2].monthRaw, null);
  assert.equal(p.activities[2].monthBasis, 'date');
  const all = aggregateActivities(p, { year: 2026, month: null, department: null });
  assert.equal(
    all.departments.reduce((n, d) => n + d.count, 0),
    3
  );
  assert.equal(all.budget.missing, 1);
  assert.equal(all.budget.value, 12.34);
  const department = aggregateActivities(p, { year: 2026, month: 1, department: '视光' });
  assert.equal(department.count, 2);
  assert.equal(department.countTarget, null);
});
test('月度汇总与活动明细口径独立，缺少单位确认不换算业绩目标', () => {
  const p = parse();
  const stats = aggregateActivities(p, { year: 2026, month: null, department: null });
  assert.equal(stats.count, 3);
  assert.equal(stats.comparison[0].summaryCount, 2);
  assert.equal(stats.comparison[6].summaryCount, null);
  assert.equal(p.annual[0].target, 90);
  const unconfirmed = parseActivities(fixture());
  assert.equal(unconfirmed.annual.find((g) => g.metric === 'revenue')!.target, null);
});
test('完整快照重复同步不重复活动，行移动后完整替换最新快照', () => {
  const t = database();
  try {
    let job = t.store.begin('cli', 1000000);
    assert.equal(job.kind, 'started');
    if (job.kind !== 'started') return;
    const first = t.store.publish(job, fixture(), parse(), 1000000);
    job = t.store.begin('cli', 1000001);
    if (job.kind !== 'started') throw new Error('lease');
    const second = t.store.publish(job, fixture(), parse(), 1000001);
    assert.equal(second.unchanged, true);
    assert.equal(first.snapshotId, second.snapshotId);
    const raw = fixture();
    raw.cells = raw.cells.map((c) => (c.row === 9 ? { ...c, row: 12 } : c));
    job = t.store.begin('cli', 1000002);
    if (job.kind !== 'started') throw new Error('lease');
    t.store.publish(job, raw, parse(raw), 1000002);
    assert.equal(t.store.latest()!.parsed.activities.length, 3);
    assert.equal(
      (t.store.db.prepare('SELECT COUNT(*) AS n FROM activity_snapshots').get() as { n: number }).n,
      2
    );
  } finally {
    t.cleanup();
  }
});
test('事务写入中途失败不会破坏上一份成功快照', () => {
  const t = database();
  try {
    const first = t.store.begin('cli', 1000000);
    if (first.kind !== 'started') throw new Error('lease');
    t.store.publish(first, fixture(), parse(), 1000000);
    const job = t.store.begin('cli', 1000001);
    if (job.kind !== 'started') throw new Error('lease');
    const invalid = parse();
    invalid.activities.push(invalid.activities[0]);
    const raw = fixture();
    raw.fetchedAt = '2026-02-01';
    raw.cells[0] = { ...raw.cells[0], string_value: '变化' };
    assert.throws(() => t.store.publish(job, raw, invalid, 1000001));
    t.store.fail(job, '校验失败，保留成功快照', 1000001);
    assert.equal(t.store.latest()!.parsed.activities.length, 3);
    assert.equal(t.store.status().lastError, '校验失败，保留成功快照');
    assert.equal(
      (t.store.db.prepare('SELECT COUNT(*) AS n FROM activity_snapshots').get() as { n: number }).n,
      1
    );
  } finally {
    t.cleanup();
  }
});
test('数据库重新打开后，快照、明细与调度状态仍然存在', () => {
  const t = database();
  try {
    const job = t.store.begin('cli', 1000000);
    if (job.kind !== 'started') throw new Error('lease');
    t.store.publish(job, fixture(), parse(), 1000000);
    const reopened = openActivityStore(t.path);
    assert.equal(reopened.latest()!.parsed.activities.length, 3);
    assert.equal(reopened.status().lastSuccessAt, new Date(1000000).toISOString());
    reopened.db.close();
  } finally {
    t.cleanup();
  }
});
test('并发同步只有一个租约，过期任务不能覆盖新任务', () => {
  const t = database();
  try {
    const first = t.store.begin('cli', 1000000);
    assert.equal(first.kind, 'started');
    assert.equal(t.store.begin('cli', 1000001).kind, 'busy');
    const newer = t.store.begin('cli', 1400000);
    if (first.kind !== 'started' || newer.kind !== 'started') throw new Error('lease');
    assert.throws(() => t.store.publish(first, fixture(), parse(), 1400001), /失效/);
    t.store.publish(newer, fixture(), parse(), 1400001);
    assert.equal(t.store.latest()!.parsed.activities.length, 3);
  } finally {
    t.cleanup();
  }
});
test('自动同步15分钟到期才读取；所有读取固定目标，不含写操作', async () => {
  const t = database();
  try {
    const raw = fixture();
    let now = 1000000,
      connections = 0;
    const calls: string[] = [];
    const connect = async (): Promise<ReadClient> => {
      connections++;
      return {
        async call(name, args) {
          calls.push(name);
          assert.equal(args.file_id, DOCUMENT_ID);
          if (name === 'get_sheet_info')
            return {
              sheets: [
                {
                  sheet_id: SHEET_ID,
                  sheet_name: '26活动',
                  row_count: 14,
                  col_count: 14,
                  used_range: { row_count: 14, col_count: 14 }
                }
              ]
            };
          assert.equal(args.sheet_id, SHEET_ID);
          if (name === 'get_cell_data') return { cells: raw.cells };
          if (name === 'get_cell_style') return { cells: [] };
          if (name === 'get_merged_cells') return { merged_cells: raw.merges };
          throw new Error('禁止写入');
        },
        async close() {}
      };
    };
    assert.equal(
      (await syncActivities('automatic', { store: t.store, connect, now: () => now })).status,
      'success'
    );
    now += SYNC_INTERVAL_MS - 1;
    assert.equal(
      (await syncActivities('automatic', { store: t.store, connect, now: () => now })).status,
      'not-due'
    );
    assert.equal(connections, 1);
    now++;
    assert.equal(
      (await syncActivities('automatic', { store: t.store, connect, now: () => now })).status,
      'success'
    );
    assert.equal(connections, 2);
    assert.equal(t.store.latest()!.parsed.activities.length, 3);
    assert.equal(calls.length, 8);
  } finally {
    t.cleanup();
  }
});
test('上游失败和不完整读取均保留成功数据，不将凭证错误原文返回', async () => {
  const t = database();
  try {
    const job = t.store.begin('cli', 1000000);
    if (job.kind !== 'started') throw new Error('lease');
    t.store.publish(job, fixture(), parse(), 1000000);
    const result = await syncActivities('cli', {
      store: t.store,
      connect: async () => {
        throw new Error('Authorization: secret-for-test');
      },
      now: () => 1000001
    });
    assert.equal(result.status, 'error');
    assert.ok(!JSON.stringify(result).includes('secret-for-test'));
    assert.equal(t.store.latest()!.parsed.activities.length, 3);
    await assert.rejects(
      () =>
        readActivitySnapshot({
          async call() {
            return { sheets: [{ sheet_id: 'other', sheet_name: '其他工作表' }] };
          },
          async close() {}
        }),
      /26活动/
    );
  } finally {
    t.cleanup();
  }
});
test(
  '真实私有快照核对：单元格、公式结果、空预算及活动数一致',
  { skip: !existsSync('data/activities.sqlite') },
  () => {
    const db = new Database('data/activities.sqlite', { readonly: true });
    try {
      const row = db
        .prepare('SELECT raw_json FROM activity_snapshots ORDER BY id DESC LIMIT 1')
        .get() as { raw_json: string } | undefined;
      if (!row) return;
      const raw = JSON.parse(row.raw_json) as RawSnapshot;
      const p = parse(raw);
      const themes = raw.cells.filter((c) => c.row > 8 && c.col === 2 && c.string_value?.trim());
      assert.equal(p.activities.length, themes.length);
      assert.equal(
        raw.cells.filter((c) => c.formula).length,
        p.activities.reduce((n, a) => n + Object.keys(a.formulas).length, 0)
      );
      for (const a of p.activities) {
        const budget = raw.cells.find((c) => c.row === a.row - 1 && c.col === 4);
        assert.equal(a.budget, budget ? (budget.number_value ?? null) : null);
      }
      assert.equal(p.issues.filter((i) => i.code === 'date-format').length, 0);
    } finally {
      db.close();
    }
  }
);
