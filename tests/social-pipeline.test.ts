import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { openReputation, readDataset, mutateDataset } from '../src/lib/reputation/store.ts';
import {
  scanSocialFiles,
  analyzeSocialQueue,
  openPipeline,
  acquirePipeline,
  resumeSocial,
  exportTrackingTasks,
  detectSheet,
  socialStatus,
  type AnalysisRunner
} from '../src/lib/reputation/pipeline.ts';
import { reputationView } from '../src/lib/reputation/aggregate.ts';
import { redactAnalysisText } from '../src/lib/reputation/analysis-core.ts';

const postId = '9000000000000000001',
  commentId = '9000000000000000002';
const post = () => ({
  视频ID: postId,
  视频描述: '和平眼科就诊体验',
  达人UID: '1000000000000000001',
  达人昵称: '测试作者',
  发布时间: '2026-12-14 09:00:00',
  采集时间: '2026-12-14 10:00:00',
  视频链接: `https://www.douyin.com/video/${postId}`,
  点赞量: '10',
  评论量: '2'
});
const reply = () => ({
  视频ID: postId,
  评论ID: commentId,
  评论内容: '和平眼科服务很好',
  评论时间: '2026-12-14 09:30:00',
  采集时间: '2026-12-14 10:01:00',
  一级评论ID: '',
  一级评论内容: '',
  引用的评论ID: '',
  引用的评论内容: '',
  视频点赞量: '11',
  视频评论量: '2'
});
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'social-unit-')),
    root = join(dir, 'input'),
    folder = join(root, '抖音和平眼科数据采集');
  mkdirSync(folder, { recursive: true });
  const db = openReputation(join(dir, 'reputation.sqlite'));
  openPipeline(db);
  // A confirmed external account is a local registry decision, not an AI inference.
  db.prepare('INSERT INTO reputation_documents VALUES(?,?,?)').run(
    'accounts',
    'local',
    JSON.stringify([{ id: post().达人UID, platform: 'douyin', status: 'external' }])
  );
  const write = (file: string, rows: Record<string, string>[], numeric = false) => {
    execFileSync(
      'python3',
      [
        '-c',
        `import sys,json,zipfile,xml.etree.ElementTree as E
p,rows,numeric=json.load(sys.stdin);ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';root=E.Element('worksheet',xmlns=ns);data=E.SubElement(root,'sheetData');headers=list(rows[0]);values=[headers]+[[r.get(k,'') for k in headers] for r in rows]
for index,values in enumerate(values,1):
 row=E.SubElement(data,'row',r=str(index))
 for col,value in enumerate(values):
  label='';n=col+1
  while n:n,x=divmod(n-1,26);label=chr(65+x)+label
  cell=E.SubElement(row,'c',r=label+str(index),t=('n' if numeric and index>1 and headers[col].endswith('ID') else 'str'));E.SubElement(cell,'v').text=value
with zipfile.ZipFile(p,'w') as z:z.writestr('xl/worksheets/sheet1.xml',E.tostring(root))
`
      ],
      { input: JSON.stringify([join(folder, file), rows, numeric]) }
    );
  };
  const scan = () =>
    scanSocialFiles(db, { root, stableMs: 0, now: Date.now() + 1000, retryFiles: true });
  const ingest = () => {
    scan();
    return scan();
  };
  const cleanup = () => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  };
  return { dir, root, folder, db, write, scan, ingest, cleanup };
}
function runner(kind = 'positive'): AnalysisRunner {
  return {
    model: 'isolated-mock-only',
    maxInput: 16000,
    maxOutput: 100,
    run: async (text) => {
      const start = text.indexOf('作品及评论上下文：\n') + '作品及评论上下文：\n'.length;
      const payload = JSON.parse(text.slice(start, text.indexOf('\n\n本次只允许返回这些 id：')));
      return {
        text: JSON.stringify({
          items: payload.items.map((item: { id: string }) => ({
            id: item.id,
            brand: 'hospital',
            valid: true,
            thirdParty: true,
            marketing: false,
            sentiment: kind,
            reason: '仅技术测试的模拟分类',
            risk: false,
            topic: '服务体验'
          }))
        }),
        inputTokens: 100,
        outputTokens: 50
      };
    }
  };
}
const limits = { limit: 10, maxCalls: 5, tokenBudget: 100000, timeoutSeconds: 5 };
test('按字段识别、稳定文件检查、19位ID保真、去重与原文件保留', () => {
  const t = fixture();
  try {
    t.write('看不出类型的文件.xlsx', [post()]);
    t.write('混合名称.xlsx', [reply()]);
    const first = t.scan();
    assert(first.every((e) => e.state === 'waiting-stable'));
    assert(t.scan().every((e) => e.state === 'processed'));
    assert.equal((t.db.prepare('SELECT COUNT(*) n FROM social_items').get() as { n: number }).n, 2);
    assert.equal(
      (t.db.prepare("SELECT id FROM social_items WHERE kind='post'").get() as { id: string }).id,
      postId
    );
    copyFileSync(join(t.folder, '看不出类型的文件.xlsx'), join(t.folder, '复制的同内容.xlsx'));
    t.ingest();
    assert(t.scan().every((e) => e.state === 'duplicate'));
    assert.equal(
      readFileSync(join(t.folder, '看不出类型的文件.xlsx')).slice(0, 2).toString(),
      'PK'
    );
    assert.equal(readDataset(t.db).assessments.length, 0);
    assert.equal(detectSheet({ headers: Object.keys(reply()), rows: [] }).kind, 'comment');
  } finally {
    t.cleanup();
  }
});
test('先到评论等待作品；父评论与引用上下文关联，不把上下文再算一条评论', () => {
  const t = fixture();
  try {
    t.write('replies.xlsx', [
      { ...reply(), 评论ID: '9000000000000000003', 一级评论ID: commentId, 引用的评论ID: commentId },
      { ...reply(), 评论内容: '请问和平眼科如何预约' }
    ]);
    assert(t.ingest().some((e) => e.state === 'waiting-parent'));
    t.write('works.xlsx', [post()]);
    t.ingest();
    t.scan();
    const rows = t.db.prepare("SELECT value FROM social_items WHERE kind='comment'").all() as {
      value: string;
    }[];
    assert.equal(rows.length, 2);
    const child = rows.map((r) => JSON.parse(r.value)).find((r) => r.parentId);
    assert.equal(child.parentText, '请问和平眼科如何预约');
    assert.equal(child.quoteText, child.parentText);
  } finally {
    t.cleanup();
  }
});
test('模拟分析成功后原文、结果及统计原子发布；再次扫描/分析不重复调用', async () => {
  const t = fixture();
  try {
    t.write('works.xlsx', [post()]);
    t.write('comments.xlsx', [reply()]);
    t.ingest();
    let calls = 0;
    const mock = runner();
    const run = {
      ...mock,
      run: async (text: string, signal: AbortSignal) => {
        calls++;
        return mock.run(text, signal);
      }
    };
    assert.equal(readDataset(t.db).posts.length, 0);
    const job = await analyzeSocialQueue(t.db, run, limits);
    assert.equal(job.processed, 2);
    assert.equal(calls, 1);
    const data = readDataset(t.db),
      view = reputationView(data, 'hospital', 'douyin', 0, data.asOf);
    assert.equal(view.postStats.positive, 1);
    assert.equal(view.commentStats.positive, 1);
    t.scan();
    await analyzeSocialQueue(t.db, run, limits);
    assert.equal(calls, 1);
    assert.equal(readDataset(t.db).snapshots.length, 2);
    const task = exportTrackingTasks(t.db, join(t.dir, 'tasks'));
    const parsed = JSON.parse(readFileSync(task.path, 'utf8'));
    assert.equal(parsed.tasks.length, 1);
    assert.match(parsed.tasks[0].url, /douyin.com\/video/);
    assert(!JSON.stringify(parsed).includes('测试作者'));
  } finally {
    t.cleanup();
  }
});
test('互动快照更新不触发重分析；文本或上下文变化入队，失败保留旧统计', async () => {
  const t = fixture();
  try {
    t.write('works.xlsx', [post()]);
    t.write('comments.xlsx', [reply()]);
    t.ingest();
    await analyzeSocialQueue(t.db, runner(), limits);
    const beforeImportAt = readDataset(t.db).imports?.douyin?.importedAt;
    assert(beforeImportAt);
    // Capture times must be newer than publication; fixed 2026-12-15 fixtures
    // become stale as real wall time advances. Export timestamps use UTC+8.
    const laterCapture = (hours: number) =>
      new Date(Date.parse(beforeImportAt) + (hours + 8) * 3600000)
        .toISOString()
        .slice(0, 19)
        .replace('T', ' ');
    const firstSeen = (
      t.db.prepare("SELECT value FROM reputation_documents WHERE kind='tracking'").get() as {
        value: string;
      }
    ).value;
    t.write('later.xlsx', [{ ...post(), 采集时间: laterCapture(24), 点赞量: '999' }]);
    t.ingest();
    assert.equal(
      (
        t.db.prepare("SELECT COUNT(*) n FROM social_items WHERE state='pending'").get() as {
          n: number;
        }
      ).n,
      0
    );
    assert.equal(
      (
        t.db.prepare("SELECT value FROM reputation_documents WHERE kind='tracking'").get() as {
          value: string;
        }
      ).value,
      firstSeen
    );
    assert.notEqual(readDataset(t.db).imports?.douyin?.importedAt, beforeImportAt);
    t.write('changed.xlsx', [
      { ...post(), 视频描述: '和平眼科新的体验记录', 采集时间: laterCapture(25) }
    ]);
    t.ingest();
    assert.equal(
      (
        t.db.prepare("SELECT COUNT(*) n FROM social_items WHERE state='pending'").get() as {
          n: number;
        }
      ).n,
      2
    );
    const fail = {
      ...runner(),
      run: async () => {
        throw Object.assign(new Error('sensitive-upstream-key'), { status: 503 });
      }
    };
    const job = await analyzeSocialQueue(t.db, fail, limits);
    assert.equal(job.calls, 1);
    assert.equal(job.state, 'paused');
    assert.equal(
      reputationView(readDataset(t.db), 'hospital', 'douyin', 0, new Date().toISOString()).postStats
        .positive,
      1
    );
    assert(!JSON.stringify(socialStatus(t.db)).includes('sensitive-upstream-key'));
    assert.equal((await analyzeSocialQueue(t.db, runner(), limits)).calls, 0);
    resumeSocial(t.db, { retryFailed: true });
    assert.equal((await analyzeSocialQueue(t.db, runner('neutral'), limits)).processed, 2);
  } finally {
    t.cleanup();
  }
});
test('单任务调用数/Token预算、连续失败、认证和额度异常均实际停止', async () => {
  for (const mode of ['calls', 'tokens', 'invalid', 'auth', 'quota']) {
    const t = fixture();
    try {
      for (let i = 0; i < 3; i++)
        t.write(`work-${i}.xlsx`, [
          {
            ...post(),
            视频ID: String(BigInt(postId) + BigInt(i * 10)),
            视频链接: `https://www.douyin.com/video/${BigInt(postId) + BigInt(i * 10)}`
          }
        ]);
      t.ingest();
      let calls = 0;
      const normal = runner();
      const run = {
        ...normal,
        run: async (text: string, signal: AbortSignal) => {
          calls++;
          if (mode === 'invalid') return { text: 'bad-json' };
          if (mode === 'auth' || mode === 'quota')
            throw Object.assign(new Error('do-not-log'), { status: mode === 'auth' ? 401 : 429 });
          return normal.run(text, signal);
        }
      };
      const job = await analyzeSocialQueue(t.db, run, {
        ...limits,
        maxCalls: mode === 'calls' ? 1 : 5,
        tokenBudget: mode === 'tokens' ? 1 : 100000
      });
      assert.equal(job.state, 'paused');
      assert.equal(calls, mode === 'tokens' ? 0 : mode === 'invalid' ? 2 : 1);
      if (mode === 'auth' || mode === 'quota' || mode === 'invalid')
        assert(socialStatus(t.db).paused);
    } finally {
      t.cleanup();
    }
  }
});
test('进程中断不自动重试不确定付费请求，锁互斥，显式恢复受次数限制', () => {
  const t = fixture();
  try {
    t.write('works.xlsx', [post()]);
    t.ingest();
    const lock = acquirePipeline(t.db);
    assert.throws(() => acquirePipeline(t.db), /另一个/);
    t.db.prepare("UPDATE social_items SET state='inflight',attempts=1").run();
    lock.release();
    const recovered = acquirePipeline(t.db);
    assert.equal(
      (t.db.prepare('SELECT state FROM social_items').get() as { state: string }).state,
      'uncertain'
    );
    assert(socialStatus(t.db).paused);
    resumeSocial(t.db);
    assert.equal(
      (t.db.prepare('SELECT state FROM social_items').get() as { state: string }).state,
      'uncertain'
    );
    resumeSocial(t.db, { retryUncertain: true });
    assert.equal(
      (t.db.prepare('SELECT state FROM social_items').get() as { state: string }).state,
      'pending'
    );
    recovered.release();
  } finally {
    t.cleanup();
  }
});
test('人工纠错优先，模型请求中途发生的人工修正也不能被覆盖', async () => {
  const t = fixture();
  try {
    t.write('works.xlsx', [post()]);
    t.ingest();
    await analyzeSocialQueue(t.db, runner(), limits);
    t.write('changed.xlsx', [
      { ...post(), 视频描述: '和平眼科更新后的体验', 采集时间: '2026-12-15 10:00:00' }
    ]);
    t.ingest();
    const mock = runner('negative');
    await analyzeSocialQueue(
      t.db,
      {
        ...mock,
        run: async (text, signal) => {
          mutateDataset(
            t.db,
            {
              action: 'classify',
              kind: 'post',
              id: postId,
              brand: 'hospital',
              sentiment: 'neutral',
              reason: '人工核实'
            },
            'admin-test'
          );
          return mock.run(text, signal);
        }
      },
      limits
    );
    assert.equal(
      reputationView(readDataset(t.db), 'hospital', 'douyin', 0, new Date().toISOString()).postStats
        .neutral,
      1
    );
    assert.equal(
      (t.db.prepare('SELECT state FROM social_items').get() as { state: string }).state,
      'manual'
    );
  } finally {
    t.cleanup();
  }
});
test('普通负面不自动报警；模型输入脱敏且不重复发送作品正文', async () => {
  const t = fixture();
  try {
    t.write('works.xlsx', [post()]);
    t.write('comments.xlsx', [
      {
        ...reply(),
        评论内容: '和平眼科预约一般。手机号13800138000 邮箱test@example.com 患者姓名：张三 联系地址：测试街道'
      }
    ]);
    t.ingest();
    const mock = runner('negative');
    await analyzeSocialQueue(
      t.db,
      {
        ...mock,
        run: async (text, signal) => {
          assert(!text.includes('13800138000'));
          assert(!text.includes('test@example.com'));
          assert(!text.includes('张三'));
          assert(text.includes('测试作者'));
          assert(!text.includes('1000000000000000001'));
          assert(!text.includes(postId));
          assert.equal(text.split('和平眼科就诊体验').length - 1, 1); // repeated title is not resent as body
          return mock.run(text, signal);
        }
      },
      limits
    );
    assert.equal(
      reputationView(readDataset(t.db), 'hospital', 'douyin', 0, new Date().toISOString()).alerts
        .length,
      0
    );
    assert(!redactAnalysisText('https://example.com/?token=private').includes('private'));
  } finally {
    t.cleanup();
  }
});
test('拒绝可能丢失精度的数值ID、损坏Excel和同批快照冲突，文件事务回滚', () => {
  const t = fixture();
  try {
    t.write('bad-id.xlsx', [post()], true);
    assert(t.ingest().some((e) => e.state === 'failed'));
    t.write('works.xlsx', [post()]);
    t.ingest();
    const before = (
      t.db.prepare("SELECT COUNT(*) n FROM reputation_documents WHERE kind='snapshots'").get() as {
        n: number;
      }
    ).n;
    t.write('conflict.xlsx', [{ ...post(), 点赞量: '888', 视频描述: '不应提交' }]);
    assert(t.ingest().some((e) => e.state === 'failed'));
    assert.equal(
      (
        t.db
          .prepare("SELECT COUNT(*) n FROM reputation_documents WHERE kind='snapshots'")
          .get() as { n: number }
      ).n,
      before
    );
    assert(
      !JSON.stringify(t.db.prepare('SELECT value FROM social_items').all()).includes('不应提交')
    );
  } finally {
    t.cleanup();
  }
});

test('文件名及到达顺序不能让旧内容覆盖新内容；采集时间相同而原文不同拒绝覆盖', () => {
  const t = fixture();
  try {
    t.write('a-new.xlsx', [
      { ...post(), 视频描述: '和平眼科较新的原文', 采集时间: '2026-12-15 10:00:00' }
    ]);
    t.write('z-old.xlsx', [post()]);
    t.ingest();
    let item = JSON.parse(
      (t.db.prepare("SELECT value FROM social_items WHERE kind='post'").get() as { value: string })
        .value
    );
    assert.equal(item.text, '和平眼科较新的原文');
    t.write('later-old.xlsx', [
      { ...post(), 视频描述: '更早的重复发现', 采集时间: '2026-12-13 10:00:00' }
    ]);
    t.ingest();
    item = JSON.parse(
      (t.db.prepare("SELECT value FROM social_items WHERE kind='post'").get() as { value: string })
        .value
    );
    assert.equal(item.text, '和平眼科较新的原文');
    t.write('same-time.xlsx', [
      { ...post(), 视频描述: '相同采集时刻冲突文本', 采集时间: '2026-12-15 10:00:00' }
    ]);
    assert(t.ingest().some((e) => e.state === 'failed'));
  } finally {
    t.cleanup();
  }
});

test('中止信号和空内容均不消耗调用；超过输入上限进入失败记录', async () => {
  const t = fixture();
  try {
    t.write('works.xlsx', [post()]);
    t.write('comments.xlsx', [{ ...reply(), 评论内容: '' }]);
    t.ingest();
    let calls = 0;
    const mock = runner();
    const run = {
      ...mock,
      run: async (text: string, signal: AbortSignal) => {
        calls++;
        return mock.run(text, signal);
      }
    };
    const stopped = new AbortController();
    stopped.abort();
    await analyzeSocialQueue(t.db, run, { ...limits, signal: stopped.signal });
    assert.equal(calls, 0);
    await analyzeSocialQueue(t.db, { ...run, maxInput: 1 }, limits);
    assert.equal(calls, 0);
    assert.equal(readDataset(t.db).comments.length, 1);
    assert.equal(
      reputationView(readDataset(t.db), 'hospital', 'douyin', 0, new Date().toISOString())
        .commentStats.total,
      0
    );
    assert(
      (
        t.db.prepare("SELECT COUNT(*) n FROM social_items WHERE state='failed'").get() as {
          n: number;
        }
      ).n > 0
    );
  } finally {
    t.cleanup();
  }
});

test('新作者策略独立配置；已有待确认账号不能被推断覆盖', async () => {
  for (const mode of ['confirmed-only', 'ai-assessed', 'registered-pending'] as const) {
    const t = fixture();
    try {
      if (mode === 'registered-pending')
        t.db
          .prepare("UPDATE reputation_documents SET value=? WHERE kind='accounts'")
          .run(JSON.stringify([{ id: post().达人UID, platform: 'douyin', status: 'pending' }]));
      else t.db.prepare("DELETE FROM reputation_documents WHERE kind='accounts'").run();
      t.write('works.xlsx', [post()]);
      const scan = () =>
        scanSocialFiles(t.db, {
          root: t.root,
          stableMs: 0,
          now: Date.now() + 1000,
          newAuthorMode: mode === 'confirmed-only' ? 'confirmed-only' : 'ai-assessed'
        });
      scan();
      scan();
      await analyzeSocialQueue(t.db, runner(), limits);
      assert.equal(
        reputationView(readDataset(t.db), 'hospital', 'douyin', 0, new Date().toISOString())
          .postStats.total,
        mode === 'ai-assessed' ? 1 : 0
      );
      t.write('snapshot.xlsx', [{ ...post(), 采集时间: '2026-12-15 10:00:00', 点赞量: '22' }]);
      t.ingest();
      assert.equal(
        reputationView(readDataset(t.db), 'hospital', 'douyin', 0, new Date().toISOString())
          .postStats.total,
        mode === 'ai-assessed' ? 1 : 0
      );
    } finally {
      t.cleanup();
    }
  }
});

test('父评论后续更新使子评论上下文入队；空队列不生成虚假任务', async () => {
  const t = fixture();
  try {
    assert.equal((await analyzeSocialQueue(t.db, runner(), limits)).state, 'idle');
    assert.equal((t.db.prepare('SELECT COUNT(*) n FROM social_jobs').get() as { n: number }).n, 0);
    t.write('works.xlsx', [post()]);
    t.write('replies.xlsx', [
      reply(),
      { ...reply(), 评论ID: '9000000000000000003', 评论内容: '同意', 一级评论ID: commentId }
    ]);
    t.ingest();
    await analyzeSocialQueue(t.db, runner(), limits);
    t.write('new-parent.xlsx', [
      { ...reply(), 评论内容: '和平眼科新的预约咨询', 采集时间: '2026-12-15 10:00:00' }
    ]);
    t.ingest();
    const child = t.db
      .prepare('SELECT state,value FROM social_items WHERE id=?')
      .get('9000000000000000003') as { state: string; value: string };
    assert.equal(child.state, 'pending');
    assert.equal(JSON.parse(child.value).parentText, '和平眼科新的预约咨询');
  } finally {
    t.cleanup();
  }
});

test('模型返回额外ID不发布伪造结果', async () => {
  const t = fixture();
  try {
    t.write('works.xlsx', [post()]);
    t.ingest();
    const mock = runner();
    const job = await analyzeSocialQueue(
      t.db,
      {
        ...mock,
        run: async () => ({
          text: JSON.stringify({
            items: [
              {
                id: 'post:unknown-item',
                brand: 'hospital',
                valid: true,
                sentiment: 'positive',
                reason: 'invalid',
                risk: false,
                topic: 'test'
              }
            ]
          })
        })
      },
      limits
    );
    assert.equal(job.processed, 0);
    assert.equal(readDataset(t.db).analysis?.length, 0);
    assert.equal(readDataset(t.db).posts.length, 0);
    assert.equal(job.state, 'completed-with-errors');
  } finally {
    t.cleanup();
  }
});

test('官方或推广作品不纳入作品口碑，但有效第三方评论独立统计', async () => {
  for (const account of ['official', 'suspected-promotion']) {
    const t = fixture();
    try {
      t.db.prepare("UPDATE reputation_documents SET value=? WHERE kind='accounts'").run(
        JSON.stringify([
          {
            id: post().达人UID,
            platform: 'douyin',
            status: account === 'official' ? 'official' : 'external',
            promotion: account === 'official' ? 'none' : 'suspected'
          }
        ])
      );
      t.write('works.xlsx', [post()]);
      t.write('comments.xlsx', [reply()]);
      t.ingest();
      let calls = 0;
      const mock = runner();
      await analyzeSocialQueue(
        t.db,
        {
          ...mock,
          run: async (text, signal) => {
            calls++;
            return mock.run(text, signal);
          }
        },
        limits
      );
      const view = reputationView(
        readDataset(t.db),
        'hospital',
        'douyin',
        0,
        new Date().toISOString()
      );
      assert.equal(view.postStats.total, 0);
      assert.equal(view.commentStats.positive, 1);
      assert.equal(calls, 1);
    } finally {
      t.cleanup();
    }
  }
});

test('性质不明或推广仅后台排除，不生成审核待办；失败不能覆盖上次成功结果', async () => {
  const { saveAnalysisRecords } = await import('../src/lib/reputation/store.ts');
  for (const mode of ['uncertain', 'marketing', 'failure']) {
    const t = fixture();
    try {
      t.write('works.xlsx', [post()]);
      t.ingest();
      const mock = runner();
      await analyzeSocialQueue(
        t.db,
        {
          ...mock,
          run: async (text, signal) => {
            const response = await mock.run(text, signal);
            const json = JSON.parse(response.text);
            if (mode !== 'failure')
              for (const item of json.items) {
                item.thirdParty = mode === 'uncertain' ? null : true;
                item.marketing = mode === 'marketing';
              }
            return { ...response, text: JSON.stringify(json) };
          }
        },
        limits
      );
      if (mode === 'failure') {
        const old = readDataset(t.db).analysis![0];
        saveAnalysisRecords(
          t.db,
          [
            {
              ...old,
              status: 'failed',
              valid: false,
              sentiment: 'unknown',
              reason: 'simulated failure'
            }
          ],
          'test'
        );
        assert.equal(
          reputationView(readDataset(t.db), 'hospital', 'douyin', 0, new Date().toISOString())
            .postStats.positive,
          1
        );
      } else {
        const data = readDataset(t.db);
        assert.equal(data.analysis![0].status, 'excluded');
        assert.equal(reputationView(data, 'hospital', 'douyin', 0, data.asOf).postStats.total, 0);
        assert(!data.assessments.some((a) => a.sentiment === 'pending'));
      }
    } finally {
      t.cleanup();
    }
  }
});

test('命令行默认拒绝正式库和未经确认的付费开关；策略变化在请求前阻止', () => {
  const t = fixture();
  try {
    const canonical = execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { encoding: 'utf8' }
    )
      .trim()
      .replace(/\/.git$/, '');
    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          [
            '--conditions=react-server',
            'scripts/social-pipeline.mjs',
            'scan',
            '--db',
            join(canonical, 'data/reputation.sqlite')
          ],
          { stdio: 'pipe' }
        ),
      (error: unknown) => (error as { status: number }).status === 1
    );
    const unopened = join(t.dir, 'not-created.sqlite');
    assert.throws(() =>
      execFileSync(
        process.execPath,
        [
          '--conditions=react-server',
          'scripts/social-pipeline.mjs',
          'once',
          '--db',
          unopened,
          '--live'
        ],
        { stdio: 'pipe' }
      )
    );
    assert.throws(() => readFileSync(unopened));
    execFileSync(
      process.execPath,
      [
        '--conditions=react-server',
        '--input-type=module',
        '-e',
        `
      import assert from 'node:assert/strict';
      import {modelStore} from './src/lib/models/store.ts';
      import {prepareInvocation} from './src/lib/models/invoke.ts';
      const s=modelStore();const p={module:'reputation-analysis',label:'isolated',model:'fixture',channelId:1,enabled:true,tokenId:1,credential:'dummy',budget:10000,maxInput:8000,maxOutput:64,concurrency:1,timeout:5,rpm:2};s.save(p);
      globalThis.fetch=async()=>{throw new Error('No network allowed')};
      await assert.rejects(()=>prepareInvocation('test','reputation-analysis',[{role:'user',content:'fixture'}],new AbortController().signal,{...p,maxOutput:128}),e=>e.status===409);
      assert.equal(s.spent('reputation-analysis'),0);s.db.close();
    `
      ],
      { env: { ...process.env, MODELS_DATABASE_PATH: join(t.dir, 'model.sqlite') }, stdio: 'pipe' }
    );
  } finally {
    t.cleanup();
  }
});

test('既有疑似官方回复和营销排除标记不被自动分析覆盖', async () => {
  const t = fixture();
  try {
    t.db.prepare('INSERT INTO reputation_documents VALUES(?,?,?)').run(
      'assessments',
      `hospital:comment:${commentId}`,
      JSON.stringify({
        id: commentId,
        kind: 'comment',
        brand: 'hospital',
        sentiment: 'irrelevant',
        excluded: true,
        reason: '昵称疑似医院官方账号，待核实；排除第三方口碑',
        exclusionCode: 'suspected-official'
      })
    );
    t.write('works.xlsx', [post()]);
    t.write('comments.xlsx', [reply()]);
    t.ingest();
    const mock = runner();
    await analyzeSocialQueue(
      t.db,
      {
        ...mock,
        run: async (text, signal) => {
          assert(!text.includes('和平眼科服务很好'));
          return mock.run(text, signal);
        }
      },
      limits
    );
    assert.equal(
      (
        t.db.prepare('SELECT state FROM social_items WHERE id=?').get(commentId) as {
          state: string;
        }
      ).state,
      'manual'
    );
    assert.equal(
      reputationView(readDataset(t.db), 'hospital', 'douyin', 0, new Date().toISOString())
        .commentStats.total,
      0
    );
  } finally {
    t.cleanup();
  }
});
