import Database from 'better-sqlite3';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { reputationView } from './aggregate.ts';
import { defaultRules } from './config.ts';
import type {
  ReputationDataset,
  ReputationMutation,
  AlertRules,
  Assessment,
  AnalysisRecord,
  AnalysisSummary
} from '../../features/reputation/api/types.ts';
export function openReputation(
  path = process.env.REPUTATION_DATABASE_PATH || 'data/reputation.sqlite'
) {
  const absolute = resolve(/* turbopackIgnore: true */ path);
  mkdirSync(dirname(absolute), { recursive: true, mode: 0o700 });
  const db = new Database(absolute);
  chmodSync(absolute, 0o600);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.exec(`CREATE TABLE IF NOT EXISTS reputation_documents (kind TEXT NOT NULL,id TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(kind,id));
  CREATE TABLE IF NOT EXISTS reputation_settings (id TEXT PRIMARY KEY,value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS reputation_overrides (id TEXT PRIMARY KEY,value TEXT NOT NULL,actor TEXT NOT NULL,at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS reputation_alerts (id TEXT PRIMARY KEY,value TEXT NOT NULL,firstSeen TEXT NOT NULL,lastSeen TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS reputation_audit (id INTEGER PRIMARY KEY,actor TEXT,at TEXT,action TEXT,target TEXT);
  CREATE TABLE IF NOT EXISTS reputation_ai_analysis (id TEXT PRIMARY KEY,kind TEXT NOT NULL,targetId TEXT NOT NULL,status TEXT NOT NULL,value TEXT NOT NULL,fingerprint TEXT NOT NULL,updatedAt TEXT NOT NULL);`);
  db.prepare('INSERT OR IGNORE INTO reputation_settings VALUES (?,?)').run(
    'rules',
    JSON.stringify(defaultRules)
  );
  return db;
}
export function importDataset(
  db: Database.Database,
  value: Omit<ReputationDataset, 'rules' | 'canManage' | 'asOf'>,
  accounts: unknown
) {
  const put = db.prepare(
    'INSERT INTO reputation_documents VALUES (?,?,?) ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value'
  );
  db.transaction(() => {
    for (const kind of ['posts', 'comments', 'assessments', 'snapshots', 'tracking'] as const)
      for (const item of value[kind]) {
        const id =
          kind === 'assessments'
            ? `${(item as Assessment).brand}:${(item as Assessment).kind}:${(item as Assessment).id}`
            : kind === 'snapshots'
              ? `${(item as ReputationDataset['snapshots'][number]).postId}:${(item as ReputationDataset['snapshots'][number]).batch}`
              : kind === 'tracking'
                ? (item as ReputationDataset['tracking'][number]).postId
                : (item as { id: string }).id;
        if (kind === 'tracking')
          db.prepare('INSERT OR IGNORE INTO reputation_documents VALUES (?,?,?)').run(
            kind,
            id,
            JSON.stringify(item)
          );
        else put.run(kind, id, JSON.stringify(item));
      }
    const existingAccounts = db
      .prepare("SELECT value FROM reputation_documents WHERE kind='accounts' AND id='local'")
      .get() as { value: string } | undefined;
    const mergedAccounts = new Map<string, unknown>();
    for (const item of [
      ...(existingAccounts ? JSON.parse(existingAccounts.value) : []),
      ...(Array.isArray(accounts) ? accounts : [])
    ])
      mergedAccounts.set(`${item.platform || 'xiaohongshu'}:${item.id}`, item);
    put.run('accounts', 'local', JSON.stringify([...mergedAccounts.values()]));
    const previous = db.prepare("SELECT value FROM reputation_settings WHERE id='meta'").get() as
      | { value: string }
      | undefined;
    const meta = previous ? JSON.parse(previous.value) : {};
    db.prepare(
      'INSERT INTO reputation_settings VALUES (?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value'
    ).run(
      'meta',
      JSON.stringify({
        importedAt: [meta.importedAt, value.importedAt].filter(Boolean).toSorted().at(-1) || null,
        issues: [...new Set([...(meta.issues || []), ...value.issues])],
        imports: { ...meta.imports, ...value.imports }
      })
    );
  })();
  refreshAlerts(db);
}
export function readDataset(db: Database.Database): ReputationDataset {
  const read = <T>(kind: string): T[] =>
    (
      db.prepare('SELECT value FROM reputation_documents WHERE kind=? ORDER BY id').all(kind) as {
        value: string;
      }[]
    ).map((r) => JSON.parse(r.value) as T);
  const setting = (id: string) =>
    JSON.parse(
      (
        db.prepare('SELECT value FROM reputation_settings WHERE id=?').get(id) as
          | { value: string }
          | undefined
      )?.value || 'null'
    );
  const overrides = new Map(
    (
      db.prepare('SELECT id,value FROM reputation_overrides').all() as {
        id: string;
        value: string;
      }[]
    ).map((r) => [r.id, JSON.parse(r.value)])
  );
  const analysis = (
    db.prepare('SELECT value FROM reputation_ai_analysis ORDER BY id').all() as { value: string }[]
  ).map((r) => JSON.parse(r.value) as AnalysisRecord);
  const byContent = new Map<string, Assessment[]>();
  for (const a of read<Assessment>('assessments')) {
    const key = `${a.kind}:${a.id}`;
    byContent.set(key, [...(byContent.get(key) || []), a]);
  }
  for (const record of analysis) {
    if (record.status !== 'analyzed' && record.status !== 'excluded') continue;
    const key = `${record.kind}:${record.targetId}`,
      candidates = byContent.get(key) || [],
      source = candidates.find((a) => a.brand === record.brand) || candidates[0],
      brand = record.brand === 'professor' ? 'professor' : 'hospital',
      next: Assessment = source
        ? {
            ...source,
            brand,
            sentiment: record.sentiment,
            reason: record.reason,
            evidence: record.evidence ?? source.evidence,
            excluded: record.status === 'excluded',
            exclusionCode: record.status === 'excluded' ? 'ai-excluded' : undefined,
            reviewMethod: '模型分析',
            risk: record.risk,
            aiAnalyzed: true,
            topic: record.topic ?? undefined
          }
        : {
            id: record.targetId,
            kind: record.kind,
            brand,
            sentiment: record.sentiment,
            reason: record.reason,
            evidence: record.evidence ?? '',
            target: brand === 'professor' ? '郭海科教授' : '和平眼科医院',
            mixed: false,
            medical: false,
            status: '待关注',
            excluded: record.status === 'excluded',
            exclusionCode: record.status === 'excluded' ? 'ai-excluded' : undefined,
            reviewMethod: '模型分析',
            risk: record.risk,
            aiAnalyzed: true,
            topic: record.topic ?? undefined
          };
    byContent.set(key, [next]);
  }
  for (const [id, value] of overrides) {
    if (!id.startsWith('classify:') || value?.action !== 'classify') continue;
    const key = `${value.kind}:${value.id}`,
      candidates = byContent.get(key) || [],
      source = candidates.find((a) => a.brand === value.brand) || candidates[0];
    if (source)
      byContent.set(key, [
        ...candidates.filter((a) => a.brand !== value.brand),
        {
          ...source,
          brand: value.brand,
          sentiment: value.sentiment,
          reason: value.reason || source.reason,
          reviewMethod: '人工纠错',
          excluded: value.sentiment === 'unknown',
          exclusionCode: value.sentiment === 'unknown' ? 'manual-unknown' : undefined
        }
      ]);
  }
  const assessments = [...byContent.values()].flat().map((a) => ({
    ...a,
    status: overrides.get(`status:${a.brand}:${a.kind}:${a.id}`)?.status ?? a.status
  }));
  const tracking = read<ReputationDataset['tracking'][number]>('tracking').map((t) => ({
    ...t,
    continuous: overrides.get(`track:${t.postId}`)?.continuous ?? t.continuous
  }));
  const meta = setting('meta');
  const aiRun = setting('ai:lastRun') as
    | { at: string; summary: AnalysisSummary }
    | null
    | undefined;
  return {
    asOf: new Date().toISOString(),
    posts: read('posts'),
    comments: read('comments'),
    assessments,
    snapshots: read('snapshots'),
    tracking,
    rules: setting('rules') as AlertRules,
    canManage: false,
    importedAt: meta?.importedAt ?? null,
    issues: meta?.issues ?? ['尚未导入本地测试样本'],
    imports: meta?.imports || {},
    analysis,
    aiStatus: {
      configured: aiRun?.summary?.configured ?? false,
      lastRunAt: aiRun?.at ?? null,
      lastSummary: aiRun?.summary ?? null
    },
    alertHistory: (
      db.prepare('SELECT value,firstSeen FROM reputation_alerts ORDER BY firstSeen DESC').all() as {
        value: string;
        firstSeen: string;
      }[]
    )
      .map((row) => {
        const alert = JSON.parse(row.value);
        return {
          ...alert,
          foundAt: row.firstSeen,
          assessment: {
            ...alert.assessment,
            status:
              overrides.get(
                `status:${alert.assessment.brand}:${alert.assessment.kind}:${alert.assessment.id}`
              )?.status ?? alert.assessment.status
          }
        };
      })
      .filter((alert) => !alert.superseded)
  };
}
export function refreshAlerts(db: Database.Database) {
  const data = readDataset(db),
    now = new Date().toISOString();
  const put = db.prepare(
    'INSERT INTO reputation_alerts VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value,lastSeen=excluded.lastSeen'
  );
  const active = new Set<string>();
  db.transaction(() => {
    for (const brand of ['hospital', 'professor'] as const)
      for (const platform of ['xiaohongshu', 'douyin', 'wechat', 'channels'] as const)
        for (const a of reputationView(data, brand, platform, 0, now).alerts) {
          active.add(a.id);
          put.run(a.id, JSON.stringify(a), now, now);
        }
    const supersede = db.prepare('SELECT id,value FROM reputation_alerts');
    const update = db.prepare('UPDATE reputation_alerts SET value=? WHERE id=?');
    for (const row of supersede.all() as { id: string; value: string }[]) {
      if (active.has(row.id)) continue;
      const value = JSON.parse(row.value) as Record<string, unknown>;
      if (value.superseded) continue;
      update.run(JSON.stringify({ ...value, superseded: true, supersededAt: now }), row.id);
    }
  })();
}
export function saveAnalysisRecords(
  db: Database.Database,
  records: AnalysisRecord[],
  actor: string
) {
  db.transaction(() => {
    const put = db.prepare(
      'INSERT INTO reputation_ai_analysis(id,kind,targetId,status,value,fingerprint,updatedAt) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,value=excluded.value,fingerprint=excluded.fingerprint,updatedAt=excluded.updatedAt'
    );
    for (const record of records) {
      if (record.status === 'failed' || record.status === 'unconfigured') {
        const previous = db
          .prepare('SELECT status FROM reputation_ai_analysis WHERE id=?')
          .get(record.id) as { status: string } | undefined;
        if (previous && ['analyzed', 'excluded'].includes(previous.status)) continue;
      }
      put.run(
        record.id,
        record.kind,
        record.targetId,
        record.status,
        JSON.stringify(record),
        record.fingerprint,
        record.updatedAt
      );
    }
    db.prepare('INSERT INTO reputation_audit(actor,at,action,target) VALUES (?,?,?,?)').run(
      actor,
      new Date().toISOString(),
      'ai-analysis',
      `${records.length} 条分析结果`
    );
  })();
}
export function recordAiRun(db: Database.Database, summary: AnalysisSummary, actor: string) {
  const at = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      "INSERT INTO reputation_settings(id,value) VALUES ('ai:lastRun',?) ON CONFLICT(id) DO UPDATE SET value=excluded.value"
    ).run(JSON.stringify({ at, summary }));
    db.prepare('INSERT INTO reputation_audit(actor,at,action,target) VALUES (?,?,?,?)').run(
      actor,
      at,
      'ai-analyze',
      `${summary.analyzed}/${summary.pending}`
    );
  })();
}
export function mutateDataset(db: Database.Database, body: ReputationMutation, actor: string) {
  db.transaction(() => {
    let key: string;
    if (body.action === 'rules') {
      key = 'rules';
      db.prepare('UPDATE reputation_settings SET value=? WHERE id=?').run(
        JSON.stringify(body.rules),
        key
      );
    } else {
      key =
        body.action === 'track'
          ? `track:${body.postId}`
          : body.action === 'classify'
            ? `classify:${body.kind}:${body.id}`
            : `status:${body.brand}:${body.kind}:${body.id}`;
      const data = readDataset(db);
      const exists =
        body.action === 'track'
          ? data.posts.some((p) => p.id === body.postId)
          : data.assessments.some(
              (a) =>
                a.id === body.id &&
                a.kind === body.kind &&
                (body.action !== 'status' || a.brand === body.brand)
            );
      if (!exists) throw new Error('记录不存在');
      db.prepare(
        'INSERT INTO reputation_overrides VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value,actor=excluded.actor,at=excluded.at'
      ).run(key, JSON.stringify(body), actor, new Date().toISOString());
    }
    db.prepare('INSERT INTO reputation_audit(actor,at,action,target) VALUES (?,?,?,?)').run(
      actor,
      new Date().toISOString(),
      body.action,
      key
    );
  })();
  refreshAlerts(db);
}
