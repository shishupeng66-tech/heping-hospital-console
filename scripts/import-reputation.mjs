import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, chmodSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { openReputation, importDataset } from '../src/lib/reputation/store.ts';
import { parseReputationExports } from '../src/lib/reputation/import.ts';

const args = process.argv.slice(2);
const flag = args.indexOf('--platform');
const platform = flag >= 0 ? args.splice(flag, 2)[1] : 'xiaohongshu';
const [worksPath, commentsPath, annotationPath] = args;
if (!annotationPath || !['xiaohongshu', 'douyin'].includes(platform)) throw new Error('Usage: reputation:import [--platform xiaohongshu|douyin] works.xlsx comments.xlsx annotations.json');
const books = JSON.parse(execFileSync('python3', [new URL('./read-reputation-xlsx.py', import.meta.url).pathname, worksPath, commentsPath], { maxBuffer: 10000000 }).toString());
if (books.some((book) => book.length !== 1)) throw new Error('每份导出必须仅含一个数据工作表');
const manual = JSON.parse(readFileSync(annotationPath, 'utf8'));
const { value, report } = parseReputationExports(platform, books[0][0], books[1][0], manual);
const hashes = [worksPath, commentsPath, annotationPath].map((path) => createHash('sha256').update(readFileSync(path)).digest('hex'));
const fingerprint = createHash('sha256').update(hashes.join(':')).digest('hex');
const manifest = `import:${platform}:${fingerprint}`;
const db = openReputation();
try {
  const existing = db.prepare('SELECT value FROM reputation_settings WHERE id=?').get(manifest);
  if (existing) {
    console.log(JSON.stringify({ ...JSON.parse(existing.value), skippedDuplicateBatch: true }));
  } else {
    for (const post of value.posts) {
      const previous = db.prepare("SELECT value FROM reputation_documents WHERE kind='posts' AND id=?").get(post.id);
      if (previous && JSON.parse(previous.value).platform !== platform) throw new Error('跨平台作品ID冲突，拒绝覆盖');
    }
    for (const comment of value.comments) {
      const previous = db.prepare("SELECT value FROM reputation_documents WHERE kind='comments' AND id=?").get(comment.id);
      if (previous && JSON.parse(previous.value).postId !== comment.postId) throw new Error('跨作品评论ID冲突，拒绝覆盖');
    }
    const same = (kind, key, row, fields) => {
      const previous = db.prepare('SELECT value FROM reputation_documents WHERE kind=? AND id=?').get(kind, key);
      if (!previous) return false;
      const old = JSON.parse(previous.value);
      return fields.every((field) => JSON.stringify(old[field]) === JSON.stringify(row[field]));
    };
    const reusedExistingDataset = value.posts.every((p) => same('posts', p.id, p, ['id','platform','title','text','authorId','account','publishedAt']))
      && value.comments.every((c) => same('comments', c.id, c, ['id','postId','text','publishedAt','parentId','parentText','quoteId','quoteText']))
      && value.snapshots.every((s) => same('snapshots', `${s.postId}:${s.batch}`, s, ['at','likes','comments']))
      && value.assessments.every((a) => same('assessments', `${a.brand}:${a.kind}:${a.id}`, a, ['sentiment','evidence','reason','excluded','status']));
    report.reusedExistingDataset = reusedExistingDataset;
    const raw = join(dirname(db.name), 'reputation', 'raw');
    mkdirSync(raw, { recursive: true, mode: 0o700 });
    for (const [index, path] of [worksPath, commentsPath, annotationPath].entries()) {
      const target = join(raw, `${platform}-${index}-${hashes[index]}${index === 2 ? '.json' : '.xlsx'}`);
      if (!reusedExistingDataset) {
        if (!existsSync(target)) copyFileSync(path, target);
        chmodSync(target, 0o600);
      }
    }
    value.imports = { [platform]: { importedAt: value.importedAt, report } };
    db.transaction(() => {
      if (!reusedExistingDataset) importDataset(db, value, manual.accounts.map((account) => ({ ...account, platform: account.platform || platform })));
      else {
        const meta = JSON.parse(db.prepare("SELECT value FROM reputation_settings WHERE id='meta'").get().value);
        db.prepare("UPDATE reputation_settings SET value=? WHERE id='meta'").run(JSON.stringify({ ...meta, imports: { ...meta.imports, ...value.imports } }));
      }
      db.prepare('INSERT INTO reputation_settings VALUES (?,?)').run(manifest, JSON.stringify({ ...report, fingerprint }));
      db.prepare('INSERT INTO reputation_audit(actor,at,action,target) VALUES (?,?,?,?)').run('local-import', new Date().toISOString(), 'import', manifest);
    })();
    const target = join(dirname(raw), `import-report-${platform}.json`);
    writeFileSync(target, JSON.stringify({ ...report, fingerprint, skippedDuplicateBatch: false }, null, 2), { mode: 0o600 });
    console.log(JSON.stringify({ ...report, skippedDuplicateBatch: false }));
  }
} finally { db.close(); }
