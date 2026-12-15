import { createHash } from 'node:crypto';
import type {
  Assessment,
  Comment,
  Platform,
  Post,
  ReputationDataset,
  Snapshot
} from '../../features/reputation/api/types.ts';

type Row = Record<string, string | null>;
export interface ExportSheet {
  headers: string[];
  rows: Row[];
}
export interface ManualAnnotations {
  accounts: {
    id: string;
    status: Post['account'];
    platform?: Platform;
    promotion?: Post['promotion'];
  }[];
  assessments: (Assessment & { sourceHash: string; contextHash?: string })[];
}
export function textHash(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}
export function contextHash(comment: Comment, post: Post): string {
  return textHash(
    [comment.text, comment.parentText || '', comment.quoteText || '', post.text, post.title].join(
      '\n'
    )
  );
}
function id(value: string | null | undefined, numeric: boolean): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error('ID必须为非空字符串');
  const result = value.trim();
  if (numeric && !/^\d+$/.test(result))
    throw new Error('长数字ID必须为原始十进制文本，不能用科学计数法或浮点数');
  return result;
}
function count(value: string | null | undefined): number | null {
  if (value == null || value.trim() === '') return null;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('互动计数无效');
  return n;
}
export function exportTimestamp(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  const text = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/.test(text))
    throw new Error('导出日期格式不支持');
  const result = new Date(text.replace(' ', 'T') + (text.length === 16 ? ':00' : '') + '+08:00');
  if (!Number.isFinite(+result)) throw new Error('导出日期无效');
  const key = new Date(+result + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
  if (key !== text.slice(0, 16).replace('T', ' ')) throw new Error('导出日期越界');
  return result.toISOString();
}
function sourceUrl(value: string | null, postId: string, platform: Platform): string {
  const fallback =
    platform === 'douyin'
      ? `https://www.douyin.com/video/${postId}`
      : `https://www.xiaohongshu.com/explore/${postId}`;
  if (!value) return fallback;
  const url = new URL(value);
  const allowed =
    platform === 'douyin'
      ? ['douyin.com', 'www.douyin.com']
      : ['xiaohongshu.com', 'www.xiaohongshu.com'];
  if (
    url.protocol !== 'https:' ||
    !allowed.includes(url.hostname) ||
    !url.pathname.endsWith('/' + postId)
  )
    throw new Error('原始链接与平台或ID不匹配');
  if (platform === 'douyin' && !/^\/(video|note)\/\d+$/.test(url.pathname))
    throw new Error('抖音作品链接类型不支持');
  return url.origin + url.pathname;
}
function unique<T>(rows: T[], key: (item: T) => string): void {
  if (new Set(rows.map(key)).size !== rows.length)
    throw new Error('同一导出含重复ID，拒绝静默覆盖');
}
export function parseReputationSources(
  platform: Platform,
  works: ExportSheet,
  replies: ExportSheet,
  accounts: ManualAnnotations['accounts'],
  existingPosts: Post[] = []
) {
  if (!['xiaohongshu', 'douyin'].includes(platform)) throw new Error('当前平台尚未接入导出');
  const dy = platform === 'douyin';
  const postKey = dy ? '视频ID' : '笔记ID';
  const bodyKey = dy ? '视频描述' : '笔记内容';
  const authorKey = dy ? '达人UID' : '博主ID';
  for (const key of works.headers.length
    ? [postKey, bodyKey, authorKey, '发布时间', '采集时间']
    : [])
    if (!works.headers.includes(key)) throw new Error(`作品缺少列：${key}`);
  for (const key of replies.headers.length ? ['评论ID', postKey, '评论内容', '采集时间'] : [])
    if (!replies.headers.includes(key)) throw new Error(`评论缺少列：${key}`);
  unique(works.rows, (r) => id(r[postKey], dy));
  unique(replies.rows, (r) => id(r.评论ID, dy));
  const posts: Post[] = works.rows.map((r) => {
    const account = accounts.find(
      (a) => a.id === r[authorKey] && (!a.platform || a.platform === platform)
    );
    return {
      id: id(r[postKey], dy),
      platform,
      title: dy
        ? (r[bodyKey] || '').split('\n')[0].slice(0, 100) || '无描述作品'
        : r.笔记标题?.trim() || '无标题笔记',
      text: r[bodyKey] || '',
      author: r[dy ? '达人昵称' : '博主昵称'] || '未提供',
      authorId: id(r[authorKey], dy),
      account: account?.status || 'pending',
      promotion: account?.promotion || 'none',
      titleSource: dy ? 'description' : r.笔记标题?.trim() ? 'source' : 'missing',
      url: sourceUrl(r[dy ? '视频链接' : '笔记链接'], id(r[postKey], dy), platform),
      publishedAt: exportTimestamp(r.发布时间)
    };
  });
  const comments: Comment[] = replies.rows.map((r) => ({
    id: id(r.评论ID, dy),
    postId: id(r[postKey], dy),
    text: r.评论内容 || '',
    publishedAt: exportTimestamp(r.评论时间),
    parentId: r.一级评论ID?.trim() ? id(r.一级评论ID, dy) : null,
    parentText: r.一级评论内容 || null,
    quoteId: r.引用的评论ID?.trim() ? id(r.引用的评论ID, dy) : null,
    quoteText: r.引用的评论内容 || null
  }));
  const byId = new Map([...existingPosts, ...posts].map((p) => [p.id, p]));
  for (const c of comments) if (!byId.has(c.postId)) throw new Error('评论关联作品缺失');
  for (const c of comments)
    if (byId.get(c.postId)!.platform !== platform) throw new Error('评论与作品平台不一致');
  const snapshots: Snapshot[] = [];
  for (const [rows, kind] of [
    [works.rows, dy ? 'videos' : 'notes'],
    [replies.rows, 'comments']
  ] as const) {
    const batch = new Map<string, Snapshot>();
    for (const r of rows) {
      const at = exportTimestamp(r.采集时间);
      if (!at) throw new Error('快照缺少采集时间');
      const value = {
        postId: id(r[postKey], dy),
        at,
        batch: `${dy ? 'douyin:' : ''}${kind}:${at}`,
        likes: count(r[kind === 'comments' ? `${dy ? '视频' : '笔记'}点赞量` : '点赞量']),
        comments: count(r[kind === 'comments' ? `${dy ? '视频' : '笔记'}评论量` : '评论量'])
      };
      const key = value.postId + ':' + value.batch;
      if (batch.has(key) && JSON.stringify(batch.get(key)) !== JSON.stringify(value))
        throw new Error('同一作品采集批次存在冲突互动值');
      batch.set(key, value);
    }
    snapshots.push(...batch.values());
  }
  return { posts, comments, snapshots };
}
export function parseReputationExports(
  platform: Platform,
  works: ExportSheet,
  replies: ExportSheet,
  manual: ManualAnnotations
) {
  if (!['xiaohongshu', 'douyin'].includes(platform)) throw new Error('当前平台尚未接入导出');
  const dy = platform === 'douyin';
  const { posts, comments, snapshots } = parseReputationSources(
    platform,
    works,
    replies,
    manual.accounts
  );
  const byId = new Map(posts.map((p) => [p.id, p]));
  const assessments: Assessment[] = [];
  for (const brand of ['hospital', 'professor'] as const)
    for (const [kind, rows] of [
      ['post', posts],
      ['comment', comments]
    ] as const)
      for (const record of rows) {
        const matches = manual.assessments.filter(
          (a) => a.kind === kind && a.id === record.id && a.brand === brand
        );
        if (matches.length !== 1) throw new Error('每条记录、每个品牌必须有且仅有一份可审计标注');
        const a = matches[0];
        const original = record.text + (kind === 'post' ? (record as Post).title : '');
        if (a.sourceHash !== textHash(original))
          throw new Error('原文变化，旧标注失效，须重新核实');
        if (
          dy &&
          kind === 'comment' &&
          a.contextHash !== contextHash(record as Comment, byId.get((record as Comment).postId)!)
        )
          throw new Error('评论上下文变化或未核验，拒绝沿用标注');
        if (!original.includes(a.evidence) || (!a.evidence && (original.trim() || !a.excluded)))
          throw new Error('标注证据不在原文；空内容只能排除');
        if (
          !a.reason ||
          !['positive', 'neutral', 'negative', 'unknown', 'irrelevant', 'pending'].includes(
            a.sentiment
          )
        )
          throw new Error('分类或判断依据缺失');
        const post = kind === 'post' ? (record as Post) : byId.get((record as Comment).postId)!;
        if (
          kind === 'post' &&
          (post.promotion === 'suspected' || post.promotion === 'confirmed') &&
          !a.excluded
        )
          throw new Error('疑似或已确认合作作品不得进入外部作品口碑');
        assessments.push(a);
      }
  const importedAt =
    snapshots
      .map((s) => s.at)
      .toSorted()
      .at(-1) || null;
  const issues = [
    `${platform}：来源为本地社媒助手导出，不代表全平台口碑。`,
    '同日快照不能计算每日增长，负面评论增长仍需跨日分类快照。'
  ];
  const value: Omit<ReputationDataset, 'rules' | 'canManage' | 'asOf'> = {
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
    importedAt,
    issues
  };
  const report = {
    platform,
    works: posts.length,
    comments: comments.length,
    snapshots: snapshots.length,
    assessments: assessments.length,
    commentPosts: new Set(comments.map((c) => c.postId)).size,
    emptyComments: comments.filter((c) => !c.text.trim()).length,
    replyRows: comments.filter((c) => c.parentId).length,
    missingSnapshotLikes: snapshots.filter((s) => s.likes === null).length,
    importedAt,
    idsPreservedAsStrings: true
  };
  return { value, report };
}
