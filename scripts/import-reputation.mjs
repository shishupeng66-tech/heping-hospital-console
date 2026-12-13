import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, chmodSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { openReputation, importDataset } from '../src/lib/reputation/store.ts';
const [notesPath, commentsPath, annotationPath] = process.argv.slice(2);
if (!annotationPath)
  throw new Error('Usage: reputation:import notes.xlsx comments.xlsx annotations.json');
const books = JSON.parse(
  execFileSync(
    'python3',
    [new URL('./read-reputation-xlsx.py', import.meta.url).pathname, notesPath, commentsPath],
    { maxBuffer: 10000000 }
  ).toString()
);
if (books.some((b) => b.length !== 1)) throw new Error('Expected one sheet per export');
const notes = books[0][0].rows,
  rows = books[1][0].rows,
  manual = JSON.parse(readFileSync(annotationPath, 'utf8'));
for (const col of ['笔记ID', '笔记内容', '博主ID', '发布时间'])
  if (!books[0][0].headers.includes(col)) throw new Error('Missing ' + col);
for (const col of ['评论ID', '笔记ID', '评论内容', '采集时间'])
  if (!books[1][0].headers.includes(col)) throw new Error('Missing ' + col);
const stamp = (v) => {
  if (!v) return null;
  const d = new Date(v.trim().replace(' ', 'T') + ':00+08:00');
  if (!Number.isFinite(+d)) throw new Error('Invalid date');
  return d.toISOString();
};
const count = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new Error('Invalid count');
  return n;
};
const id = (v) => {
  if (typeof v !== 'string' || !v.trim()) throw new Error('Missing string ID');
  return v.trim();
};
const unique = (all, key) => {
  if (new Set(all.map(key)).size !== all.length) throw new Error('Duplicate IDs');
};
unique(notes, (r) => r.笔记ID);
unique(rows, (r) => r.评论ID);
const posts = notes.map((r) => ({
  id: id(r.笔记ID),
  platform: 'xiaohongshu',
  title: r.笔记标题?.trim() || '无标题笔记',
  text: r.笔记内容 || '',
  author: r.博主昵称 || '未提供',
  authorId: id(r.博主ID),
  account: manual.accounts.find((a) => a.id === r.博主ID)?.status || 'pending',
  url: `https://www.xiaohongshu.com/explore/${encodeURIComponent(r.笔记ID)}`,
  publishedAt: stamp(r.发布时间)
}));
const comments = rows.map((r) => ({
  id: id(r.评论ID),
  postId: id(r.笔记ID),
  text: r.评论内容 || '',
  publishedAt: stamp(r.评论时间),
  parentId: r.一级评论ID || null,
  parentText: r.一级评论内容 || null,
  quoteId: r.引用的评论ID || null,
  quoteText: r.引用的评论内容 || null
}));
for (const c of comments)
  if (!posts.some((p) => p.id === c.postId)) throw new Error('Orphan comment');
const snapshots = [];
for (const [all, batch] of [
  [notes, 'notes'],
  [rows, 'comments']
]) {
  const seen = new Map();
  for (const r of all) {
    const postId = r.笔记ID;
    const v = {
      postId,
      batch: batch + ':' + stamp(r.采集时间),
      at: stamp(r.采集时间),
      likes: count(batch === 'notes' ? r.点赞量 : r.笔记点赞量),
      comments: count(batch === 'notes' ? r.评论量 : r.笔记评论量)
    };
    const key = postId + v.batch;
    if (seen.has(key) && JSON.stringify(seen.get(key)) !== JSON.stringify(v))
      throw new Error('Conflicting snapshot');
    seen.set(key, v);
  }
  snapshots.push(...seen.values());
}
const assessments = [];
for (const brand of ['hospital', 'professor'])
  for (const [kind, all] of [
    ['post', posts],
    ['comment', comments]
  ])
    for (const record of all) {
      const a = manual.assessments.find(
        (a) => a.kind === kind && a.id === record.id && a.brand === brand
      );
      if (!a) throw new Error(`Missing annotation ${brand}/${kind}/${record.id}`);
      if (
        a.sourceHash !==
        createHash('sha256')
          .update(record.text + (kind === 'post' ? record.title : ''))
          .digest('hex')
      )
        throw new Error('Stale annotation: review changed original first');
      if (
        !a.evidence ||
        !(record.text + (kind === 'post' ? record.title : '')).includes(a.evidence)
      )
        throw new Error('Evidence absent in original');
      assessments.push(a);
    }
const issues = [
  '历史测试样本不代表全平台口碑；来源为用户提供的两份 Excel。',
  '评论导出没有用户ID：疑似官方昵称评论保留待确认并排除第三方统计。',
  '同日快照不能计算每日增长；负面评论增长待多批次分类数据后启用。',
  '5.2万点赞笔记按管理者指示排除，品牌归属仍未确认。'
];
const data = {
  posts,
  comments,
  snapshots,
  assessments,
  tracking: posts.map((p) => ({
    postId: p.id,
    firstSeen: snapshots
      .filter((s) => s.postId === p.id)
      .map((s) => s.at)
      .toSorted()[0],
    days: 5,
    continuous: false
  })),
  importedAt: snapshots
    .map((s) => s.at)
    .sort()
    .at(-1),
  issues
};
const db = openReputation(),
  root = join(dirname(db.name), 'reputation', 'raw');
mkdirSync(root, { recursive: true, mode: 0o700 });
for (const [i, path] of [notesPath, commentsPath, annotationPath].entries()) {
  const h = createHash('sha256').update(readFileSync(path)).digest('hex'),
    out = join(root, `${i}-${h}${i === 2 ? '.json' : '.xlsx'}`);
  copyFileSync(path, out);
  chmodSync(out, 0o600);
}
importDataset(db, data, manual.accounts);
db.close();
const report = {
  posts: posts.length,
  comments: comments.length,
  commentPosts: new Set(comments.map((c) => c.postId)).size,
  snapshots: snapshots.length,
  assessments: assessments.length,
  missingTitles: posts.filter((p) => p.title === '无标题笔记').length,
  replyRows: comments.filter((c) => c.parentId).length,
  missingSnapshotLikes: snapshots.filter((s) => s.likes === null).length
};
writeFileSync(join(dirname(root), 'import-report.json'), JSON.stringify(report, null, 2), {
  mode: 0o600
});
console.log(JSON.stringify(report));
