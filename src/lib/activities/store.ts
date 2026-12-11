import Database from 'better-sqlite3';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type {
  ParsedActivities,
  RawSnapshot,
  SyncRun,
  SyncStatus,
  ActivityRecord
} from '../../features/activities/api/types.ts';
export const SYNC_INTERVAL_MS = 15 * 60 * 1000;
export function openActivityStore(
  file = process.env.ACTIVITY_DATABASE_PATH || 'data/activities.sqlite'
) {
  const path = resolve(/* turbopackIgnore: true */ file);
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new Database(path);
  chmodSync(path, 0o600);
  db.pragma('journal_mode=WAL');
  db.pragma('busy_timeout=5000');
  db.pragma('foreign_keys=ON');
  db.exec(`CREATE TABLE IF NOT EXISTS activity_snapshots(id INTEGER PRIMARY KEY AUTOINCREMENT,digest TEXT UNIQUE NOT NULL,created_at TEXT NOT NULL,raw_json TEXT NOT NULL,parsed_json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS activity_records(snapshot_id INTEGER NOT NULL REFERENCES activity_snapshots(id),source_row INTEGER NOT NULL,event_json TEXT NOT NULL,PRIMARY KEY(snapshot_id,source_row));
  CREATE TABLE IF NOT EXISTS activity_sync_runs(id INTEGER PRIMARY KEY AUTOINCREMENT,trigger TEXT NOT NULL,started_at TEXT NOT NULL,finished_at TEXT,status TEXT NOT NULL,message TEXT,snapshot_id INTEGER REFERENCES activity_snapshots(id));
  CREATE TABLE IF NOT EXISTS activity_sync_state(id INTEGER PRIMARY KEY CHECK(id=1),snapshot_id INTEGER REFERENCES activity_snapshots(id),last_success_at TEXT,last_attempt_at TEXT,last_error TEXT,lease_id TEXT,lease_until INTEGER NOT NULL DEFAULT 0);
  INSERT OR IGNORE INTO activity_sync_state(id) VALUES(1);`);
  interface State {
    snapshot_id: number | null;
    last_success_at: string | null;
    last_attempt_at: string | null;
    last_error: string | null;
    lease_id: string | null;
    lease_until: number;
  }
  function state() {
    return db.prepare('SELECT * FROM activity_sync_state WHERE id=1').get() as State;
  }
  function begin(trigger: 'manual' | 'automatic' | 'cli', now = Date.now()) {
    return db
      .transaction(() => {
        const s = state();
        if (s.lease_until > now) return { kind: 'busy' as const };
        if (
          trigger === 'automatic' &&
          s.last_attempt_at &&
          now - Date.parse(s.last_attempt_at) < SYNC_INTERVAL_MS
        )
          return { kind: 'not-due' as const };
        if (trigger === 'manual' && s.last_attempt_at && now - Date.parse(s.last_attempt_at) < 5000)
          return { kind: 'cooldown' as const };
        // A process interrupted during reading never publishes its unfinished snapshot.
        if (s.lease_id)
          db.prepare(
            "UPDATE activity_sync_runs SET status='error',finished_at=?,message='前次同步中断，保留上次成功数据' WHERE status='running'"
          ).run(new Date(now).toISOString());
        const lease = randomUUID();
        const started = new Date(now).toISOString();
        db.prepare(
          'UPDATE activity_sync_state SET last_attempt_at=?,lease_id=?,lease_until=? WHERE id=1'
        ).run(started, lease, now + 5 * 60 * 1000);
        const runId = Number(
          db
            .prepare(
              "INSERT INTO activity_sync_runs(trigger,started_at,status) VALUES(?,?,'running')"
            )
            .run(trigger, started).lastInsertRowid
        );
        return { kind: 'started' as const, lease, runId };
      })
      .immediate();
  }
  function publish(
    job: { lease: string; runId: number },
    raw: RawSnapshot,
    parsed: ParsedActivities,
    now = Date.now()
  ) {
    return db
      .transaction(() => {
        if (state().lease_id !== job.lease) throw new Error('同步任务已失效，未发布数据');
        const digest = createHash('sha256')
          .update(
            JSON.stringify({
              rows: raw.rows,
              cols: raw.cols,
              cells: raw.cells,
              styles: raw.styles,
              merges: raw.merges,
              parserVersion: parsed.parserVersion,
              unit: parsed.moneyTargetUnit
            })
          )
          .digest('hex');
        const existing = db
          .prepare('SELECT id FROM activity_snapshots WHERE digest=?')
          .get(digest) as { id: number } | undefined;
        let snapshotId = existing?.id;
        if (!snapshotId) {
          const { activities, ...summary } = parsed;
          snapshotId = Number(
            db
              .prepare(
                'INSERT INTO activity_snapshots(digest,created_at,raw_json,parsed_json) VALUES(?,?,?,?)'
              )
              .run(
                digest,
                new Date(now).toISOString(),
                JSON.stringify(raw),
                JSON.stringify(summary)
              ).lastInsertRowid
          );
          const insert = db.prepare('INSERT INTO activity_records VALUES(?,?,?)');
          for (const record of activities)
            insert.run(snapshotId, record.row, JSON.stringify(record));
        }
        const time = new Date(now).toISOString();
        db.prepare(
          'UPDATE activity_sync_state SET snapshot_id=?,last_success_at=?,last_error=NULL,lease_id=NULL,lease_until=0 WHERE id=1'
        ).run(snapshotId, time);
        db.prepare(
          "UPDATE activity_sync_runs SET status='success',finished_at=?,snapshot_id=? WHERE id=?"
        ).run(time, snapshotId, job.runId);
        return { snapshotId, unchanged: !!existing };
      })
      .immediate();
  }
  function fail(job: { lease: string; runId: number }, message: string, now = Date.now()) {
    db.transaction(() => {
      if (state().lease_id !== job.lease) return;
      db.prepare(
        'UPDATE activity_sync_state SET last_error=?,lease_id=NULL,lease_until=0 WHERE id=1'
      ).run(message);
      db.prepare(
        "UPDATE activity_sync_runs SET status='error',finished_at=?,message=? WHERE id=?"
      ).run(new Date(now).toISOString(), message, job.runId);
    }).immediate();
  }
  function latest() {
    const s = state();
    if (!s.snapshot_id) return null;
    const row = db
      .prepare('SELECT id,created_at,parsed_json,raw_json FROM activity_snapshots WHERE id=?')
      .get(s.snapshot_id) as {
      id: number;
      created_at: string;
      parsed_json: string;
      raw_json: string;
    };
    const activities = (
      db
        .prepare('SELECT event_json FROM activity_records WHERE snapshot_id=? ORDER BY source_row')
        .all(row.id) as { event_json: string }[]
    ).map((r) => JSON.parse(r.event_json) as ActivityRecord);
    const raw = JSON.parse(row.raw_json) as RawSnapshot;
    return {
      id: row.id,
      syncedAt: s.last_success_at,
      parsed: { ...JSON.parse(row.parsed_json), activities } as ParsedActivities,
      verification: raw.verification
    };
  }
  function status(configured = !!process.env.TENCENT_DOCS_TOKEN, now = Date.now()): SyncStatus {
    const s = state();
    return {
      lastSuccessAt: s.last_success_at,
      lastAttemptAt: s.last_attempt_at,
      nextSyncAt: s.last_attempt_at
        ? new Date(Date.parse(s.last_attempt_at) + SYNC_INTERVAL_MS).toISOString()
        : null,
      lastError: s.last_error,
      running: s.lease_until > now,
      intervalMinutes: 15,
      configured
    };
  }
  function runs(limit = 20): SyncRun[] {
    return db
      .prepare(
        'SELECT id,trigger,started_at AS startedAt,finished_at AS finishedAt,status,message,snapshot_id AS snapshotId FROM activity_sync_runs ORDER BY id DESC LIMIT ?'
      )
      .all(limit) as SyncRun[];
  }
  return { db, begin, publish, fail, latest, status, runs };
}
let singleton: ReturnType<typeof openActivityStore> | undefined;
export function activityStore() {
  return (singleton ??= openActivityStore());
}
