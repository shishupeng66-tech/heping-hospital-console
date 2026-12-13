import type {
  Assessment,
  ReputationDataset,
  Brand,
  Platform,
  Alert,
  Snapshot
} from '../../features/reputation/api/types.ts';
const delta = (a: number | null, b: number | null) =>
  a === null || b === null ? null : Math.max(0, a - b);
const valid = (a: Assessment) =>
  !a.excluded && ['positive', 'neutral', 'negative'].includes(a.sentiment);
const distribution = (all: Assessment[]) => ({
  total: all.length,
  positive: all.filter((a) => a.sentiment === 'positive').length,
  neutral: all.filter((a) => a.sentiment === 'neutral').length,
  negative: all.filter((a) => a.sentiment === 'negative').length
});
export interface CalendarFilter {
  year: number;
  month: number;
  day: number;
}
export function matchesCalendar(date: string | null, filter?: CalendarFilter): boolean {
  if (!filter?.year) return true;
  if (!date || !Number.isFinite(Date.parse(date))) return false;
  const key = new Date(Date.parse(date) + 8 * 3600000).toISOString().slice(0, 10);
  return (
    Number(key.slice(0, 4)) === filter.year &&
    (!filter.month || Number(key.slice(5, 7)) === filter.month) &&
    (!filter.day || Number(key.slice(8, 10)) === filter.day)
  );
}
export function inRange(date: string | null, days: number, now: string): boolean {
  if (!days) return true;
  if (!date) return false;
  const age = Date.parse(now) - Date.parse(date);
  return Number.isFinite(age) && age >= 0 && age < days * 86400000;
}
export function latestSnapshot(data: ReputationDataset, id: string): Snapshot | undefined {
  return data.snapshots
    .filter((s) => s.postId === id)
    .toSorted((a, b) => b.at.localeCompare(a.at))[0];
}
export function dailyGrowth(
  data: ReputationDataset,
  id: string
): { likes: number | null; comments: number | null } | null {
  const list = data.snapshots
    .filter((s) => s.postId === id)
    .toSorted((a, b) => b.at.localeCompare(a.at));
  const latest = list[0];
  if (!latest) return null;
  const older = list.find((s) => {
    const age = Date.parse(latest.at) - Date.parse(s.at);
    return age >= 86400000 && age <= 2 * 86400000;
  });
  if (!older) return null;

  const days = (Date.parse(latest.at) - Date.parse(older.at)) / 86400000;
  return {
    likes:
      delta(latest.likes, older.likes) === null ? null : delta(latest.likes, older.likes)! / days,
    comments:
      delta(latest.comments, older.comments) === null
        ? null
        : delta(latest.comments, older.comments)! / days
  };
}
export function reputationView(
  data: ReputationDataset,
  brand: Brand,
  platform: Platform,
  days: number,
  now: string,
  calendar?: CalendarFilter
) {
  const posts = data.posts.filter((p) => p.platform === platform);
  const byId = new Map(posts.map((p) => [p.id, p]));
  const comments = new Map(data.comments.map((c) => [c.id, c]));
  const rows = data.assessments.filter(
    (a) =>
      a.brand === brand && byId.has(a.kind === 'post' ? a.id : comments.get(a.id)?.postId || '')
  );
  const visible = rows.filter((a) => {
    const date = a.kind === 'post' ? byId.get(a.id)!.publishedAt : comments.get(a.id)!.publishedAt;
    return inRange(date, Math.max(0, days), now) && matchesCalendar(date, calendar);
  });
  const works = visible.filter(
    (a) =>
      a.kind === 'post' &&
      byId.get(a.id)!.account === 'external' &&
      (!byId.get(a.id)!.promotion || byId.get(a.id)!.promotion === 'none') &&
      valid(a)
  );
  const replies = visible.filter((a) => a.kind === 'comment' && valid(a));
  const pending = visible.filter(
    (a) => !a.excluded && a.sentiment === 'pending' && a.status !== '已处理'
  );
  const heat = (id: string) => {
    const snap = latestSnapshot(data, id);
    return snap?.likes != null && snap?.comments != null ? snap.likes + snap.comments : null;
  };
  const ranked = (sentiment: string, historical: boolean) =>
    works
      .filter(
        (a) =>
          a.sentiment === sentiment &&
          heat(a.id) !== null &&
          (historical || inRange(byId.get(a.id)!.publishedAt, 30, now))
      )
      .toSorted((a, b) => {
        return heat(b.id)! - heat(a.id)! || a.id.localeCompare(b.id);
      })
      .slice(0, 3);
  const alerts: Alert[] = [];
  for (const a of visible.filter(valid)) {
    const post = byId.get(a.kind === 'post' ? a.id : comments.get(a.id)!.postId)!;
    if (
      a.kind === 'post' &&
      (post.account !== 'external' || (post.promotion && post.promotion !== 'none'))
    )
      continue;
    const s = latestSnapshot(data, post.id),
      g = dailyGrowth(data, post.id),
      r = data.rules,
      reasons: string[] = [];
    if (a.kind === 'post' && a.sentiment === 'positive') {
      if (s?.likes !== null && s?.likes !== undefined && s.likes >= r.positiveLikes)
        reasons.push('累计点赞达到正向阈值');
      if (s?.comments !== null && s?.comments !== undefined && s.comments >= r.positiveComments)
        reasons.push('累计评论达到正向阈值');
      if (g?.likes !== null && g?.likes !== undefined && g.likes >= r.positiveDailyLikes)
        reasons.push('日均新增点赞达到正向阈值');
    }
    if (a.sentiment === 'negative') {
      if (a.kind === 'post') {
        if (s?.likes !== null && s?.likes !== undefined && s.likes >= r.negativeLikes)
          reasons.push('累计点赞达到负面阈值');
        if (s?.comments !== null && s?.comments !== undefined && s.comments >= r.negativeComments)
          reasons.push('累计评论达到负面阈值');
        if (g?.likes !== null && g?.likes !== undefined && g.likes >= r.negativeDailyLikes)
          reasons.push('日均新增点赞达到负面阈值');
      }
      if (a.medical && r.medicalFeedback) reasons.push('重点医疗服务用户反馈，事实待核实');
      if (a.risk) reasons.push('模型判断存在值得关注的舆情风险，事实仍需核实');
    }
    // Negative-comment growth needs two dated classification batches; total-comment growth is insufficient.
    if (reasons.length)
      alerts.push({
        id: `${brand}:${a.kind}:${a.id}`,
        assessment: a,
        post,
        text: a.evidence,
        reasons,
        foundAt: data.importedAt || '',
        type: a.sentiment === 'positive' ? 'positive' : 'negative'
      });
  }
  return {
    works,
    replies,
    pending,
    postStats: distribution(works),
    commentStats: distribution(replies),
    ranked,
    alerts,
    posts: byId,
    comments,
    visible
  };
}

export interface ThemeStat {
  topic: string;
  count: number;
  samples: { kind: 'post' | 'comment'; id: string }[];
}
export function reputationThemes(
  data: ReputationDataset,
  brand: Brand,
  platform: Platform,
  days = 0,
  now = new Date().toISOString(),
  calendar?: CalendarFilter
): { positive: ThemeStat[]; negative: ThemeStat[]; pending: boolean } {
  const view = reputationView(data, brand, platform, days, now, calendar);
  const groups = {
    positive: new Map<string, ThemeStat>(),
    negative: new Map<string, ThemeStat>()
  };
  let annotated = false;
  for (const a of view.visible) {
    if (a.excluded || !a.topic?.trim() || !['positive', 'negative'].includes(a.sentiment)) continue;
    const topic = a.topic.trim();
    annotated = true;
    const key = topic.toLocaleLowerCase('zh-CN').replace(/[\s，。！？、,.!?]+/g, '');
    const group = a.sentiment === 'positive' ? groups.positive : groups.negative;
    const current = group.get(key) || { topic, count: 0, samples: [] };
    current.count += 1;
    current.samples.push({ kind: a.kind, id: a.id });
    group.set(key, current);
  }
  const list = (group: Map<string, ThemeStat>) =>
    [...group.values()]
      .toSorted((x, y) => y.count - x.count || x.topic.localeCompare(y.topic, 'zh-CN'))
      .slice(0, 3);
  return { positive: list(groups.positive), negative: list(groups.negative), pending: !annotated };
}

/** A deterministic plan only: does not schedule or issue collection requests. */
export function trackingPlan(data: ReputationDataset, postId: string, now = data.asOf) {
  const post = data.posts.find((p) => p.id === postId);
  const track = data.tracking.find((t) => t.postId === postId);
  const reasons: string[] = [];
  if (track?.continuous) reasons.push('管理员持续追踪标记');
  if (post)
    for (const brand of ['hospital', 'professor'] as const) {
      const view = reputationView(data, brand, post.platform, 0, now);
      if (
        ['positive', 'negative'].some((tone) =>
          view.ranked(tone, false).some((a) => a.id === postId)
        )
      )
        reasons.push('近30天品牌口碑TOP3');
      if (view.alerts.some((a) => a.post.id === postId && a.assessment.status !== '已处理'))
        reasons.push('未处理的品牌预警');
    }
  const first = track?.firstSeen;
  const day = first ? new Date(Date.parse(first) + 8 * 3600000).toISOString().slice(0, 10) : null;
  const until = day
    ? new Date(Date.parse(day + 'T00:00:00+08:00') + (track?.days || 5) * 86400000).toISOString()
    : null;
  const latest = latestSnapshot(data, postId);
  const needsDetailLookup =
    !latest ||
    latest.comments == null ||
    latest.likes == null ||
    latest.comments === 0 ||
    (latest.comments > 0 && !data.comments.some((c) => c.postId === postId));
  return {
    continuous: reasons.length > 0,
    reasons: [...new Set(reasons)],
    firstSeen: first || null,
    until,
    active: reasons.length > 0 || !!(until && now < until),
    needsDetailLookup
  };
}
