import type Database from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import {
  readdirSync,
  statSync,
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  existsSync
} from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import {
  parseReputationSources,
  exportTimestamp,
  type ExportSheet,
  type ManualAnnotations
} from './import.ts';
import {
  buildTargets,
  analysisFingerprint,
  prompt,
  extractJson,
  modelResult,
  normalizeEvaluation,
  redactAnalysisText,
  type Target
} from './analysis-core.ts';
import { readDataset, refreshAlerts, saveAnalysisRecords, recordAiRun } from './store.ts';
import { trackingPlan, reputationView } from './aggregate.ts';
import type {
  Post,
  Comment,
  Platform,
  AnalysisRecord,
  AnalysisSummary
} from '../../features/reputation/api/types.ts';

export type SocialPlatform = 'xiaohongshu' | 'douyin';
type Kind = 'post' | 'comment';
interface Item {
  key: string;
  platform: SocialPlatform;
  kind: Kind;
  id: string;
  postId: string;
  value: string;
  fingerprint: string;
  state: string;
  attempts: number;
  captured: number;
}
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const keyOf = (platform: Platform, kind: Kind, id: string) => `${platform}:${kind}:${id}`;
function touchDataset(db: Database.Database, platforms: SocialPlatform[], at: string) {
  const row = db.prepare("SELECT value FROM reputation_settings WHERE id='meta'").get() as
    | { value: string }
    | undefined;
  const meta = row ? JSON.parse(row.value) : {},
    imports = { ...meta.imports };
  for (const platform of platforms) {
    const previous = imports[platform] || { report: { source: 'automatic-social-worker' } };
    imports[platform] = {
      ...previous,
      importedAt: [previous.importedAt, at].filter(Boolean).toSorted().at(-1)
    };
  }
  db.prepare(
    "INSERT INTO reputation_settings VALUES('meta',?) ON CONFLICT(id) DO UPDATE SET value=excluded.value"
  ).run(
    JSON.stringify({
      ...meta,
      imports,
      issues: meta.issues || ['本地社媒助手导出；原始文件保留，当前样本不代表全平台口碑。'],
      importedAt: [meta.importedAt, at].filter(Boolean).toSorted().at(-1)
    })
  );
}
export function contentFingerprint(target: Target): string {
  return sha(
    JSON.stringify([
      target.text,
      target.postText,
      target.parentText,
      target.quoteText,
      target.authorInfo
    ])
  );
}
export function openPipeline(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS social_files(hash TEXT PRIMARY KEY,path TEXT NOT NULL,platform TEXT,kind TEXT,state TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,error TEXT,updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS social_observations(path TEXT PRIMARY KEY,size INTEGER NOT NULL,mtime REAL NOT NULL,stable_since INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS social_items(key TEXT PRIMARY KEY,platform TEXT NOT NULL,kind TEXT NOT NULL,id TEXT NOT NULL,postId TEXT NOT NULL,value TEXT NOT NULL,fingerprint TEXT NOT NULL,state TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,error TEXT,updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS social_jobs(id TEXT PRIMARY KEY,state TEXT NOT NULL,calls INTEGER NOT NULL,token_reserved INTEGER NOT NULL,token_actual INTEGER NOT NULL,max_calls INTEGER NOT NULL,max_tokens INTEGER NOT NULL,error TEXT,created INTEGER NOT NULL,updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS social_control(id TEXT PRIMARY KEY,value TEXT NOT NULL);
  `);
  if (
    !(db.prepare('PRAGMA table_info(social_items)').all() as { name: string }[]).some(
      (c) => c.name === 'captured'
    )
  )
    db.exec('ALTER TABLE social_items ADD COLUMN captured INTEGER NOT NULL DEFAULT 0');
  const initialized = db.prepare("SELECT value FROM social_control WHERE id='baseline-v1'").get();
  if (!initialized)
    db.transaction(() => {
      const data = readDataset(db);
      const put = db.prepare(
        'INSERT OR IGNORE INTO social_items(key,platform,kind,id,postId,value,fingerprint,state,updated) VALUES(?,?,?,?,?,?,?,?,?)'
      );
      for (const target of buildTargets(data)) {
        const post = data.posts.find((p) => p.id === target.postId)!;
        if (!['xiaohongshu', 'douyin'].includes(post.platform)) continue;
        const raw = target.kind === 'post' ? post : data.comments.find((c) => c.id === target.id)!;
        put.run(
          keyOf(post.platform, target.kind, target.id),
          post.platform,
          target.kind,
          target.id,
          target.postId,
          JSON.stringify(raw),
          contentFingerprint(target),
          'baseline',
          Date.now()
        );
      }
      db.prepare('INSERT INTO social_control VALUES(?,?)').run(
        'baseline-v1',
        JSON.stringify({ at: new Date().toISOString(), historicalAutoAnalysis: false })
      );
    })();
  const baseline = readDataset(db);
  if (!db.prepare("SELECT 1 FROM social_control WHERE id='author-context-v1'").get())
    db.transaction(() => {
      for (const target of buildTargets(baseline)) {
        const post = baseline.posts.find((p) => p.id === target.postId)!;
        db.prepare("UPDATE social_items SET fingerprint=? WHERE key=? AND state='baseline'").run(
          contentFingerprint(target),
          keyOf(post.platform, target.kind, target.id)
        );
      }
      db.prepare('INSERT INTO social_control VALUES(?,?)').run('author-context-v1', 'true');
    })();
  for (const item of db
    .prepare('SELECT key,postId,kind FROM social_items WHERE captured=0')
    .all() as { key: string; postId: string; kind: Kind }[]) {
    const times = baseline.snapshots
      .filter(
        (s) =>
          s.postId === item.postId &&
          (item.kind === 'comment' ? s.batch.includes('comments') : !s.batch.includes('comments'))
      )
      .map((s) => Date.parse(s.at));
    if (times.length)
      db.prepare('UPDATE social_items SET captured=? WHERE key=?').run(
        Math.max(...times),
        item.key
      );
  }
}
function protectedItem(db: Database.Database, kind: Kind, id: string): boolean {
  if (db.prepare('SELECT 1 FROM reputation_overrides WHERE id=?').get(`classify:${kind}:${id}`))
    return true;
  return (
    db.prepare("SELECT value FROM reputation_documents WHERE kind='assessments'").all() as {
      value: string;
    }[]
  ).some((row) => {
    const a = JSON.parse(row.value);
    return (
      a.kind === kind &&
      a.id === id &&
      a.excluded &&
      (/管理者.*排除|明确要求排除|昵称疑似.*官方|官方回复|流量卡广告/.test(a.reason) ||
        ['suspected-official', 'contact-promotion', 'suspected-promotion'].includes(
          a.exclusionCode
        ))
    );
  });
}
function stagedData(db: Database.Database) {
  const data = readDataset(db);
  const posts = new Map(data.posts.map((p) => [p.id, p]));
  const comments = new Map(data.comments.map((c) => [c.id, c]));
  for (const item of db.prepare('SELECT kind,value FROM social_items').all() as {
    kind: Kind;
    value: string;
  }[]) {
    if (item.kind === 'post') {
      const post = JSON.parse(item.value) as Post;
      posts.set(post.id, post);
    } else {
      const comment = JSON.parse(item.value) as Comment;
      comments.set(comment.id, comment);
    }
  }
  return { ...data, posts: [...posts.values()], comments: [...comments.values()] };
}
function stage(
  db: Database.Database,
  platform: SocialPlatform,
  posts: Post[],
  comments: Comment[],
  now: number,
  captured: Map<string, number>
) {
  const previous = stagedData(db);
  const fresh = <T extends Post | Comment>(kind: Kind, rows: T[]) =>
    rows.filter((raw) => {
      const old = db
        .prepare('SELECT * FROM social_items WHERE key=?')
        .get(keyOf(platform, kind, raw.id)) as Item | undefined;
      const at = captured.get(`${kind}:${raw.id}`) || 0;
      if (old && at < old.captured) return false;
      if (old && at === old.captured) {
        const before = JSON.parse(old.value);
        if (before.text !== raw.text || (kind === 'post' && before.title !== (raw as Post).title))
          throw new Error('同一采集时间原文冲突');
      }
      return true;
    });
  posts = fresh('post', posts);
  comments = fresh('comment', comments);
  for (const p of posts) {
    const old = previous.posts.find((row) => row.id === p.id);
    if (old && old.platform !== platform) throw new Error('跨平台作品ID冲突');
  }
  for (const c of comments) {
    const old = previous.comments.find((row) => row.id === c.id);
    if (old && old.postId !== c.postId) throw new Error('跨作品评论ID冲突');
  }
  const allPosts = new Map(previous.posts.map((p) => [p.id, p]));
  posts.forEach((p) => allPosts.set(p.id, p));
  const allComments = new Map(previous.comments.map((c) => [c.id, c]));
  comments.forEach((c) => {
    const before = allComments.get(c.id);
    allComments.set(c.id, {
      ...c,
      parentText:
        c.parentText || (before?.parentId === c.parentId ? before?.parentText : null) || null,
      quoteText: c.quoteText || (before?.quoteId === c.quoteId ? before?.quoteText : null) || null
    });
  });
  const capturedTime = (id: string) =>
    Math.max(
      captured.get(`comment:${id}`) || 0,
      (
        db
          .prepare("SELECT captured FROM social_items WHERE platform=? AND kind='comment' AND id=?")
          .get(platform, id) as { captured: number } | undefined
      )?.captured || 0
    );
  for (const [id, c] of allComments) {
    const parent = c.parentId ? allComments.get(c.parentId) : undefined;
    const quote = c.quoteId ? allComments.get(c.quoteId) : undefined;
    if ((parent && parent.postId !== c.postId) || (quote && quote.postId !== c.postId))
      throw new Error('跨作品上下文关联冲突');
    allComments.set(id, {
      ...c,
      parentText:
        parent && capturedTime(parent.id) > capturedTime(c.id)
          ? parent.text
          : c.parentText || parent?.text || null,
      quoteText:
        quote && capturedTime(quote.id) > capturedTime(c.id)
          ? quote.text
          : c.quoteText || quote?.text || null
    });
  }
  const merged = {
    ...previous,
    posts: [...allPosts.values()],
    comments: [...allComments.values()]
  };
  const touched = new Set([...posts.map((p) => p.id), ...comments.map((c) => c.postId)]);
  let queued = 0;
  for (const target of buildTargets(merged, platform).filter((t) => touched.has(t.postId))) {
    const key = keyOf(platform, target.kind, target.id),
      fp = contentFingerprint(target);
    const old = db.prepare('SELECT * FROM social_items WHERE key=?').get(key) as Item | undefined;
    const raw = target.kind === 'post' ? allPosts.get(target.id)! : allComments.get(target.id)!;
    const capturedAt = captured.get(`${target.kind}:${target.id}`) || old?.captured || 0;
    if (old?.fingerprint === fp) {
      db.prepare('UPDATE social_items SET captured=MAX(captured,?) WHERE key=?').run(
        capturedAt,
        key
      );
      // Non-content metadata can change without invalidating an accepted classification.
      db.prepare('UPDATE social_items SET value=? WHERE key=?').run(JSON.stringify(raw), key);
      const active = db
        .prepare('SELECT value FROM reputation_documents WHERE kind=? AND id=?')
        .get(target.kind === 'post' ? 'posts' : 'comments', target.id) as
        | { value: string }
        | undefined;
      if (
        (old.state === 'baseline' || old.state === 'done') &&
        active &&
        !isDeepStrictEqual(JSON.parse(active.value), raw)
      )
        db.prepare('UPDATE reputation_documents SET value=? WHERE kind=? AND id=?').run(
          JSON.stringify(raw),
          target.kind === 'post' ? 'posts' : 'comments',
          target.id
        );
      continue;
    }
    const state = protectedItem(db, target.kind, target.id) ? 'manual' : 'pending';
    db.prepare(`INSERT INTO social_items(key,platform,kind,id,postId,value,fingerprint,state,attempts,updated) VALUES(?,?,?,?,?,?,?,?,0,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,fingerprint=excluded.fingerprint,state=excluded.state,attempts=0,error=NULL,updated=excluded.updated`).run(
      key,
      platform,
      target.kind,
      target.id,
      target.postId,
      JSON.stringify(raw),
      fp,
      state,
      now
    );
    db.prepare('UPDATE social_items SET captured=MAX(captured,?) WHERE key=?').run(capturedAt, key);
    if (state === 'pending') queued++;
  }
  return queued;
}
export function detectSheet(sheet: ExportSheet): { platform: SocialPlatform; kind: Kind } {
  const has = (...names: string[]) => names.every((name) => sheet.headers.includes(name));
  const dy = has('视频ID'),
    xhs = has('笔记ID');
  if (dy === xhs) throw new Error('无法唯一识别平台字段');
  const platform = dy ? 'douyin' : 'xiaohongshu';
  if (has('评论ID', '评论内容', '采集时间')) return { platform, kind: 'comment' };
  if (has(dy ? '视频描述' : '笔记内容', dy ? '达人UID' : '博主ID', '发布时间', '采集时间'))
    return { platform, kind: 'post' };
  throw new Error('无法识别作品或评论字段');
}
export interface ScanOptions {
  root: string;
  platform?: SocialPlatform;
  stableMs?: number;
  now?: number;
  retryFiles?: boolean;
  newAuthorMode?: 'confirmed-only' | 'ai-assessed';
}
export function scanSocialFiles(db: Database.Database, options: ScanOptions) {
  openPipeline(db);
  const now = options.now ?? Date.now(),
    stableMs = options.stableMs ?? 10000;
  const root = resolve(options.root),
    events: { file: string; state: string; queued?: number; error?: string }[] = [];
  if (!existsSync(root)) throw new Error('数据根目录不存在');
  const files: string[] = [];
  for (const [folder, platform] of [
    ['抖音和平眼科数据采集', 'douyin'],
    ['小红书和平眼科采集', 'xiaohongshu']
  ] as const) {
    if (options.platform && options.platform !== platform) continue;
    const dir = join(root, folder);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir, { withFileTypes: true }))
      if (f.isFile() && /\.xlsx$/i.test(f.name) && !/^~\$|\.download|\.part/i.test(f.name))
        files.push(join(dir, f.name));
  }
  const ready: {
    path: string;
    hash: string;
    sheet: ExportSheet;
    platform: SocialPlatform;
    kind: Kind;
  }[] = [];
  for (const path of files.toSorted()) {
    const file = path.slice(root.length + 1),
      stat = statSync(path);
    const old = db.prepare('SELECT * FROM social_observations WHERE path=?').get(path) as
      | { size: number; mtime: number; stable_since: number }
      | undefined;
    if (!old || old.size !== stat.size || old.mtime !== stat.mtimeMs) {
      db.prepare(
        'INSERT INTO social_observations VALUES(?,?,?,?) ON CONFLICT(path) DO UPDATE SET size=excluded.size,mtime=excluded.mtime,stable_since=excluded.stable_since'
      ).run(path, stat.size, stat.mtimeMs, now);
      events.push({ file, state: 'waiting-stable' });
      continue;
    }
    if (now - old.stable_since < stableMs || now - stat.mtimeMs < stableMs) {
      events.push({ file, state: 'waiting-stable' });
      continue;
    }
    if (stat.size > 40 * 1024 * 1024) {
      events.push({ file, state: 'rejected-size' });
      continue;
    }
    const hash = sha(readFileSync(path));
    const known = db.prepare('SELECT state,attempts FROM social_files WHERE hash=?').get(hash) as
      | { state: string; attempts: number }
      | undefined;
    if (
      known?.state === 'processed' ||
      (known?.state === 'failed' && (!options.retryFiles || known.attempts >= 3))
    ) {
      events.push({
        file,
        state: known.state === 'processed' ? 'duplicate' : 'failed-needs-review'
      });
      continue;
    }
    try {
      const books = JSON.parse(
        execFileSync(
          'python3',
          [
            fileURLToPath(new URL('../../../scripts/read-reputation-xlsx.py', import.meta.url)),
            path
          ],
          { maxBuffer: 32 * 1024 * 1024, timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] }
        ).toString()
      );
      if (books.length !== 1 || books[0].length !== 1) throw new Error('仅支持一个数据工作表');
      const sheet = books[0][0] as ExportSheet,
        type = detectSheet(sheet);
      if (options.platform && type.platform !== options.platform)
        throw new Error('字段平台与限定平台不一致');
      const after = statSync(path);
      if (
        after.size !== stat.size ||
        after.mtimeMs !== stat.mtimeMs ||
        sha(readFileSync(path)) !== hash
      ) {
        events.push({ file, state: 'waiting-stable' });
        continue;
      }
      ready.push({ path, hash, sheet, ...type });
    } catch {
      db.prepare(
        `INSERT INTO social_files(hash,path,state,attempts,error,updated) VALUES(?,?,'failed',1,?,?) ON CONFLICT(hash) DO UPDATE SET state='failed',attempts=attempts+1,error=excluded.error,updated=excluded.updated`
      ).run(hash, path, 'Excel损坏、ID精度或字段校验失败；原文件保留', now);
      events.push({ file, state: 'failed', error: 'Excel读取/字段校验失败' });
    }
  }
  // Works first; comments may arrive on another scan or refer to an existing work.
  for (const input of ready.toSorted(
    (a, b) => Number(a.kind === 'comment') - Number(b.kind === 'comment')
  )) {
    const file = input.path.slice(root.length + 1);
    try {
      const queued = db.transaction(() => {
        const data = stagedData(db);
        const registry = db
          .prepare("SELECT value FROM reputation_documents WHERE kind='accounts' AND id='local'")
          .get() as { value: string } | undefined;
        const accounts: ManualAnnotations['accounts'] = registry ? JSON.parse(registry.value) : [];
        const empty: ExportSheet = { headers: [], rows: [] };
        const parsed = parseReputationSources(
          input.platform,
          input.kind === 'post' ? input.sheet : empty,
          input.kind === 'comment' ? input.sheet : empty,
          accounts,
          data.posts
        );
        {
          for (const post of parsed.posts) {
            const registry = accounts.find(
              (a) => a.id === post.authorId && (!a.platform || a.platform === input.platform)
            );
            const prior = data.posts.find(
              (p) => p.platform === input.platform && p.authorId === post.authorId
            );
            // Explicitly flagged/official/cooperation accounts are never inferred away.
            if (!registry && !prior && options.newAuthorMode !== 'confirmed-only') {
              post.account = 'external';
              post.authorUnlisted = true;
            } else if (!registry && prior) {
              post.account = prior.account;
              post.promotion = prior.promotion;
              if (prior.authorUnlisted) post.authorUnlisted = true;
            }
          }
        }
        const captures = new Map(
          input.sheet.rows.map((row) => [
            `${input.kind}:${row[input.kind === 'comment' ? '评论ID' : input.platform === 'douyin' ? '视频ID' : '笔记ID']}`,
            Date.parse(exportTimestamp(row.采集时间)!)
          ])
        );
        const queued = stage(db, input.platform, parsed.posts, parsed.comments, now, captures);
        const put = db.prepare(
          'INSERT OR IGNORE INTO reputation_documents(kind,id,value) VALUES(?,?,?)'
        );
        for (const snapshot of parsed.snapshots) {
          const id = `${snapshot.postId}:${snapshot.batch}`,
            value = JSON.stringify(snapshot);
          const old = db
            .prepare("SELECT value FROM reputation_documents WHERE kind='snapshots' AND id=?")
            .get(id) as { value: string } | undefined;
          if (old && !isDeepStrictEqual(JSON.parse(old.value), snapshot))
            throw new Error('同批互动快照冲突');
          put.run('snapshots', id, value);
        }
        for (const post of parsed.posts)
          put.run(
            'tracking',
            post.id,
            JSON.stringify({
              postId: post.id,
              firstSeen: new Date(now).toISOString(),
              days: 5,
              continuous: false
            })
          );
        const latest = parsed.snapshots
          .map((s) => s.at)
          .toSorted()
          .at(-1);
        if (latest) touchDataset(db, [input.platform], latest);
        db.prepare(
          `INSERT INTO social_files(hash,path,platform,kind,state,attempts,updated) VALUES(?,?,?,?,'processed',1,?) ON CONFLICT(hash) DO UPDATE SET state='processed',error=NULL,updated=excluded.updated`
        ).run(input.hash, input.path, input.platform, input.kind, now);
        return queued;
      })();
      refreshAlerts(db);
      events.push({ file, state: 'processed', queued });
    } catch (error) {
      const waiting = error instanceof Error && error.message === '评论关联作品缺失';
      const message = waiting ? '等待对应作品文件' : 'ID、上下文或快照冲突，已回滚此文件';
      db.prepare(
        `INSERT INTO social_files(hash,path,platform,kind,state,attempts,error,updated) VALUES(?,?,?,?,?,1,?,?) ON CONFLICT(hash) DO UPDATE SET state=excluded.state,error=excluded.error,attempts=attempts+1,updated=excluded.updated`
      ).run(
        input.hash,
        input.path,
        input.platform,
        input.kind,
        waiting ? 'waiting-parent' : 'failed',
        message,
        now
      );
      events.push({ file, state: waiting ? 'waiting-parent' : 'failed', error: message });
    }
  }
  return events;
}

export interface AnalysisRunner {
  model: string;
  maxInput: number;
  maxOutput: number;
  run(
    text: string,
    signal: AbortSignal
  ): Promise<{ text: string; inputTokens?: number; outputTokens?: number }>;
}
export interface JobOptions {
  platform?: SocialPlatform;
  limit: number;
  maxCalls: number;
  tokenBudget: number;
  timeoutSeconds: number;
  maxConsecutiveFailures?: number;
  signal?: AbortSignal;
}
function pause(db: Database.Database, code: string) {
  db.prepare(
    "INSERT INTO social_control VALUES('paused',?) ON CONFLICT(id) DO UPDATE SET value=excluded.value"
  ).run(JSON.stringify({ code, at: new Date().toISOString() }));
}
export function resumeSocial(
  db: Database.Database,
  { retryFailed = false, retryUncertain = false } = {}
) {
  db.transaction(() => {
    db.prepare("DELETE FROM social_control WHERE id='paused'").run();
    if (retryFailed)
      db.prepare(
        "UPDATE social_items SET state='pending' WHERE state='failed' AND attempts<2"
      ).run();
    if (retryUncertain)
      db.prepare(
        "UPDATE social_items SET state='pending' WHERE state='uncertain' AND attempts<2"
      ).run();
  })();
}
/** Explicit opt-in smoke sample only; never part of a normal scan/watch pass. */
export function queueHistoricalSample(
  db: Database.Database,
  platform: SocialPlatform,
  limit: number
) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10)
    throw new Error('历史小样本上限为10条');
  const busy = db
    .prepare(
      "SELECT COUNT(*) n FROM social_items WHERE platform=? AND state IN ('pending','inflight','failed','uncertain')"
    )
    .get(platform) as { n: number };
  if (busy.n) throw new Error('已有未完成任务，先处理或恢复原任务，不追加历史样本');
  const rows = db
    .prepare(
      "SELECT * FROM social_items WHERE platform=? AND state='baseline' ORDER BY CASE kind WHEN 'comment' THEN 0 ELSE 1 END,key"
    )
    .all(platform) as Item[];
  const selected = rows
    .filter((row) => JSON.parse(row.value).text?.trim() && !protectedItem(db, row.kind, row.id))
    .slice(0, limit);
  db.transaction(() => {
    for (const row of selected)
      db.prepare("UPDATE social_items SET state='pending',updated=? WHERE key=?").run(
        Date.now(),
        row.key
      );
  })();
  return selected.length;
}
export function acquirePipeline(db: Database.Database, now = Date.now()) {
  const owner = randomUUID();
  db.transaction(() => {
    const lock = db.prepare("SELECT value FROM social_control WHERE id='lock'").get() as
      | { value: string }
      | undefined;
    if (lock && JSON.parse(lock.value).until > now) throw new Error('另一个自动处理程序正在运行');
    const stale = db
      .prepare("SELECT COUNT(*) AS n FROM social_items WHERE state='inflight'")
      .get() as { n: number };
    if (stale.n) {
      db.prepare(
        "UPDATE social_items SET state='uncertain',error='进程中断，费用待核对；须人工确认重试' WHERE state='inflight'"
      ).run();
      db.prepare(
        "UPDATE social_jobs SET state='paused',error='interrupted' WHERE state='running'"
      ).run();
      pause(db, 'interrupted-billing-uncertain');
    }
    db.prepare(
      "INSERT INTO social_control VALUES('lock',?) ON CONFLICT(id) DO UPDATE SET value=excluded.value"
    ).run(JSON.stringify({ owner, until: now + 180000 }));
  }).immediate();
  return {
    heartbeat: () => {
      db.transaction(() => {
        const current = db.prepare("SELECT value FROM social_control WHERE id='lock'").get() as
          | { value: string }
          | undefined;
        if (!current || JSON.parse(current.value).owner !== owner)
          throw new Error('处理锁已失效，已停止任务');
        db.prepare("UPDATE social_control SET value=? WHERE id='lock'").run(
          JSON.stringify({ owner, until: Date.now() + 180000 })
        );
      }).immediate();
    },
    release: () => {
      const value = db.prepare("SELECT value FROM social_control WHERE id='lock'").get() as
        | { value: string }
        | undefined;
      if (value && JSON.parse(value.value).owner === owner)
        db.prepare("DELETE FROM social_control WHERE id='lock'").run();
    }
  };
}
function publish(db: Database.Database, item: Item, target: Target, record: AnalysisRecord) {
  const current = db.prepare('SELECT fingerprint FROM social_items WHERE key=?').get(item.key) as
    | { fingerprint: string }
    | undefined;
  if (!current || current.fingerprint !== item.fingerprint) return false;
  if (protectedItem(db, item.kind, item.id)) {
    db.prepare("UPDATE social_items SET state='manual' WHERE key=?").run(item.key);
    return false;
  }
  const put = db.prepare(
    'INSERT INTO reputation_documents(kind,id,value) VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value'
  );
  if (
    item.kind === 'comment' &&
    !db.prepare("SELECT 1 FROM reputation_documents WHERE kind='posts' AND id=?").get(item.postId)
  ) {
    const parent = db
      .prepare("SELECT value FROM social_items WHERE kind='post' AND id=?")
      .get(item.postId) as { value: string } | undefined;
    if (!parent) throw new Error('来源作品缺失');
    put.run('posts', item.postId, parent.value); // raw-only source has no valid assessment yet
  }
  put.run(item.kind === 'post' ? 'posts' : 'comments', item.id, item.value);
  saveAnalysisRecords(
    db,
    [{ ...record, fingerprint: analysisFingerprint(target) }],
    'social-pipeline'
  );
  db.prepare(
    "UPDATE social_items SET state='done',error=NULL,updated=? WHERE key=? AND fingerprint=?"
  ).run(Date.now(), item.key, item.fingerprint);
  return true;
}
function safeFailure(error: unknown): { code: string; stop: boolean } {
  const e = error as { status?: number; statusCode?: number; name?: string };
  const status = e?.status ?? e?.statusCode;
  if (status === 429) return { code: 'quota-or-rate-limit', stop: true };
  if (status === 401 || status === 403) return { code: 'authentication-or-disabled', stop: true };
  if (status === 409) return { code: 'model-configuration-required', stop: true };
  if (status === 502 || status === 503) return { code: 'gateway-unavailable', stop: true };
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError')
    return { code: 'request-stopped-or-timed-out', stop: true };
  return { code: 'invalid-model-result-or-request-failed', stop: false };
}
export async function analyzeSocialQueue(
  db: Database.Database,
  runner: AnalysisRunner,
  options: JobOptions
) {
  openPipeline(db);
  if (
    !Number.isSafeInteger(options.limit) ||
    options.limit < 1 ||
    options.limit > 200 ||
    !Number.isSafeInteger(options.maxCalls) ||
    options.maxCalls < 1 ||
    options.maxCalls > 50 ||
    !Number.isSafeInteger(options.tokenBudget) ||
    options.tokenBudget < 1 ||
    options.tokenBudget > 1000000
  )
    throw new Error('单次样本、调用数或Token预算无效');
  const paused = db.prepare("SELECT value FROM social_control WHERE id='paused'").get() as
    | { value: string }
    | undefined;
  if (paused)
    return { state: 'paused', reason: JSON.parse(paused.value).code, calls: 0, processed: 0 };
  const rows = db
    .prepare(
      "SELECT * FROM social_items WHERE state='pending' AND attempts<2 ORDER BY CASE kind WHEN 'post' THEN 0 ELSE 1 END,updated,key"
    )
    .all() as Item[];
  const pending = rows
    .filter((row) => !options.platform || row.platform === options.platform)
    .slice(0, options.limit);
  if (!pending.length) return { state: 'idle', calls: 0, processed: 0 };
  const id = randomUUID(),
    now = Date.now();
  db.prepare("INSERT INTO social_jobs VALUES(?,'running',0,0,0,?,?,NULL,?,?)").run(
    id,
    options.maxCalls,
    options.tokenBudget,
    now,
    now
  );
  const data = stagedData(db),
    targets = new Map(buildTargets(data).map((t) => [`${t.kind}:${t.id}`, t]));
  let calls = 0,
    reserved = 0,
    actual = 0,
    processed = 0,
    failures = 0,
    reason = '';
  const publishedPlatforms = new Set<SocialPlatform>();
  const summary: AnalysisSummary = {
    configured: true,
    scanned: pending.length,
    pending: pending.length,
    analyzed: 0,
    skipped: 0,
    excluded: 0,
    failed: 0
  };
  const groups = new Map<string, Item[]>();
  for (const row of pending) {
    if (protectedItem(db, row.kind, row.id)) {
      db.prepare("UPDATE social_items SET state='manual' WHERE key=?").run(row.key);
      summary.skipped++;
      continue;
    }
    const target = targets.get(`${row.kind}:${row.id}`)!;
    const post = data.posts.find((p) => p.id === row.postId)!;
    if (
      !target.text.trim() ||
      (row.kind === 'post' &&
        (post.account === 'official' || (post.promotion && post.promotion !== 'none')))
    ) {
      const record: AnalysisRecord = {
        id: `${row.kind}:${row.id}`,
        kind: row.kind,
        targetId: row.id,
        status: 'excluded',
        brand: 'unknown',
        valid: false,
        sentiment: 'unknown',
        reason: !target.text.trim() ? '空内容，不调用模型' : '官方或合作作品，不计入外部作品口碑',
        risk: false,
        topic: null,
        fingerprint: row.fingerprint,
        model: null,
        updatedAt: new Date().toISOString()
      };
      db.transaction(() => publish(db, row, target, record))();
      publishedPlatforms.add(row.platform);
      processed++;
      summary.excluded++;
      continue;
    }
    groups.set(row.postId, [...(groups.get(row.postId) || []), row]);
  }
  outer: for (const group of groups.values()) {
    let rest = [...group];
    while (rest.length) {
      if (options.signal?.aborted) {
        reason = 'stopped-by-operator';
        break outer;
      }
      if (calls >= options.maxCalls) {
        reason = 'job-call-limit';
        break outer;
      }
      const batch: Item[] = [];
      let text = '',
        bound = 0;
      for (const candidate of rest) {
        const trial = [...batch, candidate];
        const aliases = trial.map((item, index) => ({
          ...targets.get(`${item.kind}:${item.id}`)!,
          id: `item-${index}`,
          postId: 'context'
        }));
        const candidateText = prompt(
          { postId: 'context', postText: aliases[0].postText, targets: aliases },
          aliases.map((t) => `${t.kind}:${t.id}`)
        );
        const inputBound = Buffer.byteLength(candidateText, 'utf8') + 384;
        if (inputBound > runner.maxInput || trial.length > 20) break;
        batch.push(candidate);
        text = candidateText;
        bound = inputBound + runner.maxOutput;
      }
      if (!batch.length) {
        db.prepare(
          "UPDATE social_items SET state='failed',error='单项及必要上下文超过输入上限；请人工检查' WHERE key=?"
        ).run(rest[0].key);
        summary.failed++;
        rest.shift();
        continue;
      }
      if (reserved + bound > options.tokenBudget) {
        reason = 'job-token-budget';
        break outer;
      }
      db.transaction(() => {
        calls++;
        reserved += bound;
        for (const item of batch)
          db.prepare(
            "UPDATE social_items SET state='inflight',attempts=attempts+1 WHERE key=? AND fingerprint=?"
          ).run(item.key, item.fingerprint);
        db.prepare('UPDATE social_jobs SET calls=?,token_reserved=?,updated=? WHERE id=?').run(
          calls,
          reserved,
          Date.now(),
          id
        );
      }).immediate();
      try {
        const signal = AbortSignal.any([
          AbortSignal.timeout(Math.min(90, Math.max(5, options.timeoutSeconds)) * 1000),
          ...(options.signal ? [options.signal] : [])
        ]);
        const response = await runner.run(text, signal);
        const usage = (response.inputTokens ?? 0) + (response.outputTokens ?? 0);
        actual += usage;
        const result = modelResult.parse(extractJson(response.text));
        const expected = new Set(batch.map((item, index) => `${item.kind}:item-${index}`));
        if (
          result.items.length !== expected.size ||
          new Set(result.items.map((r) => r.id)).size !== expected.size ||
          result.items.some((r) => !expected.has(r.id))
        )
          throw new Error('模型返回的项目ID不完整或重复');
        db.transaction(() => {
          for (const [index, item] of batch.entries()) {
            const value = result.items.find((r) => r.id === `${item.kind}:item-${index}`)!;
            const normalized = normalizeEvaluation(value),
              valid = normalized.valid;
            const record: AnalysisRecord = {
              id: `${item.kind}:${item.id}`,
              kind: item.kind,
              targetId: item.id,
              status: valid ? 'analyzed' : 'excluded',
              brand: value.brand,
              valid,
              sentiment: normalized.sentiment,
              reason: normalized.reason,
              thirdParty: normalized.thirdParty,
              marketing: normalized.marketing,
              evidence: targets.get(`${item.kind}:${item.id}`)!.text.slice(0, 400),
              risk: valid && value.sentiment === 'negative' && value.risk,
              topic: valid ? redactAnalysisText(value.topic) : null,
              fingerprint: item.fingerprint,
              model: runner.model,
              updatedAt: new Date().toISOString()
            };
            if (publish(db, item, targets.get(`${item.kind}:${item.id}`)!, record)) {
              publishedPlatforms.add(item.platform);
              if (valid) summary.analyzed++;
              else summary.excluded++;
              processed++;
            } else summary.skipped++;
          }
          refreshAlerts(db);
          db.prepare('UPDATE social_jobs SET token_actual=?,updated=? WHERE id=?').run(
            actual,
            Date.now(),
            id
          );
        })();
        failures = 0;
        if (usage > bound) {
          reason = 'unexpected-token-usage';
          pause(db, reason);
          break outer;
        }
      } catch (error) {
        const failure = safeFailure(error);
        failures++;
        db.transaction(() => {
          for (const item of batch)
            db.prepare(
              "UPDATE social_items SET state='failed',error=? WHERE key=? AND fingerprint=?"
            ).run(failure.code, item.key, item.fingerprint);
        })();
        summary.failed += batch.length;
        if (failure.stop || failures >= (options.maxConsecutiveFailures ?? 2)) {
          reason = failure.code;
          pause(db, reason);
          break outer;
        }
      }
      rest = rest.slice(batch.length);
    }
  }
  const state = reason ? 'paused' : summary.failed ? 'completed-with-errors' : 'completed';
  summary.pending = pending.length - processed - summary.skipped;
  summary.reason = reason || undefined;
  db.transaction(() => {
    db.prepare('UPDATE social_jobs SET state=?,error=?,token_actual=?,updated=? WHERE id=?').run(
      state,
      reason || null,
      actual,
      Date.now(),
      id
    );
    recordAiRun(db, summary, 'social-pipeline');
    if (processed) touchDataset(db, [...publishedPlatforms], new Date().toISOString());
  })();
  return {
    id,
    state,
    reason: reason || undefined,
    calls,
    tokenReserved: reserved,
    tokenActual: actual,
    processed
  };
}
export function exportTrackingTasks(
  db: Database.Database,
  directory: string,
  now = new Date().toISOString()
) {
  const data = readDataset(db),
    tasks = [];
  for (const post of data.posts) {
    const related = (['hospital', 'professor'] as const).some((brand) => {
      const view = reputationView(data, brand, post.platform, 0, now);
      return (
        view.works.some((a) => a.id === post.id) ||
        view.replies.some((a) => view.comments.get(a.id)?.postId === post.id)
      );
    });
    if (!related) continue;
    const plan = trackingPlan(data, post.id, now);
    if (!plan.active) continue;
    tasks.push({
      taskId: sha(`${post.platform}:${post.id}:${now.slice(0, 10)}`).slice(0, 24),
      platform: post.platform,
      postId: post.id,
      url: post.url,
      firstSeen: plan.firstSeen,
      trackingUntil: plan.until,
      continuous: plan.continuous,
      reasons: plan.reasons.length ? plan.reasons : ['发现当天起5天常规追踪'],
      needsDetailLookup: plan.needsDetailLookup
    });
  }
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(resolve(directory), 'social-tracking-tasks.json'),
    tmp = path + '.tmp';
  writeFileSync(
    tmp,
    JSON.stringify(
      { schemaVersion: 1, generatedAt: now, execution: 'plan-only-no-Dot-actions', tasks },
      null,
      2
    ),
    { mode: 0o600 }
  );
  renameSync(tmp, path);
  return { path, count: tasks.length };
}
export function socialStatus(db: Database.Database) {
  return {
    files: db.prepare('SELECT state,COUNT(*) count FROM social_files GROUP BY state').all(),
    queue: db
      .prepare('SELECT platform,state,COUNT(*) count FROM social_items GROUP BY platform,state')
      .all(),
    paused:
      (
        db.prepare("SELECT value FROM social_control WHERE id='paused'").get() as
          | { value: string }
          | undefined
      )?.value ?? null,
    jobs: db.prepare('SELECT * FROM social_jobs ORDER BY created DESC LIMIT 10').all()
  };
}
