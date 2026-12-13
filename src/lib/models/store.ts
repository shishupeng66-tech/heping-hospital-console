import Database from 'better-sqlite3';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { ModelError } from './gateway.ts';
export interface ModelPolicy {
  module: 'ai-chat' | 'connection-test' | 'reputation-analysis';
  label: string;
  model: string;
  channelId: number;
  enabled: boolean;
  tokenId: number;
  credential: string;
  budget: number;
  maxInput: number;
  maxOutput: number;
  concurrency: number;
  timeout: number;
  rpm: number;
}
export interface AuditRow {
  id: string;
  employee: string;
  module: string;
  source: string;
  model: string;
  status: string;
  started: number;
  ended: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  reserved: number;
  charged: number;
  gateway_id: string | null;
}
export function openModelStore(path = process.env.MODELS_DATABASE_PATH || 'data/models.sqlite') {
  const file = resolve(/* turbopackIgnore: true */ path);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new Database(file);
  chmodSync(file, 0o600);
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');
  db.exec(`CREATE TABLE IF NOT EXISTS model_policy (module TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS model_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS model_audit (id TEXT PRIMARY KEY, employee TEXT NOT NULL, module TEXT NOT NULL, source TEXT NOT NULL, model TEXT NOT NULL, status TEXT NOT NULL, started INTEGER NOT NULL, ended INTEGER, input_tokens INTEGER, output_tokens INTEGER, reserved INTEGER NOT NULL, charged INTEGER NOT NULL, gateway_id TEXT, lease_until INTEGER NOT NULL, settled INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS model_audit_module_time ON model_audit(module,started);
  CREATE TABLE IF NOT EXISTS model_admin_lock (id INTEGER PRIMARY KEY CHECK(id=1), until_time INTEGER NOT NULL);`);
  if (
    !(db.prepare('PRAGMA table_info(model_audit)').all() as { name: string }[]).some(
      (c) => c.name === 'settled'
    )
  )
    db.exec('ALTER TABLE model_audit ADD COLUMN settled INTEGER NOT NULL DEFAULT 0');
  function policies() {
    return (db.prepare('SELECT value FROM model_policy').all() as { value: string }[]).map(
      (r) => JSON.parse(r.value) as ModelPolicy
    );
  }
  function getPolicy(module: string) {
    const row = db.prepare('SELECT value FROM model_policy WHERE module=?').get(module) as
      | { value: string }
      | undefined;
    if (!row) throw new ModelError(409, '请管理员先配置此业务模块的模型和额度');
    return JSON.parse(row.value) as ModelPolicy;
  }
  function save(policy: ModelPolicy) {
    db.prepare(
      'INSERT INTO model_policy VALUES (?,?) ON CONFLICT(module) DO UPDATE SET value=excluded.value'
    ).run(policy.module, JSON.stringify(policy));
  }
  function acquireAdmin() {
    db.transaction(() => {
      const now = Date.now();
      if (
        (
          db
            .prepare('SELECT COUNT(*) AS n FROM model_audit WHERE lease_until>? AND status=?')
            .get(now, 'running') as { n: number }
        ).n
      )
        throw new ModelError(409, '请等待当前模型调用结束后再修改配置');
      if (
        ((
          db.prepare('SELECT until_time FROM model_admin_lock WHERE id=1').get() as
            | { until_time: number }
            | undefined
        )?.until_time ?? 0) > now
      )
        throw new ModelError(409, '其他管理员正在修改模型配置');
      db.prepare(
        'INSERT INTO model_admin_lock VALUES(1,?) ON CONFLICT(id) DO UPDATE SET until_time=excluded.until_time'
      ).run(now + 120000);
    }).immediate();
  }
  function releaseAdmin() {
    db.prepare('DELETE FROM model_admin_lock WHERE id=1').run();
  }
  function reserve(
    module: string,
    employee: string,
    source: string,
    model: string,
    inputBound: number,
    rate: number,
    expected?: ModelPolicy
  ) {
    return db
      .transaction(() => {
        const now = Date.now();
        const policy = getPolicy(module);
        if (
          policy.model !== model ||
          (expected && JSON.stringify(expected) !== JSON.stringify(policy))
        )
          throw new ModelError(409, '模型配置刚刚更新，请重新发送请求');
        if (
          ((
            db.prepare('SELECT until_time FROM model_admin_lock WHERE id=1').get() as
              | { until_time: number }
              | undefined
          )?.until_time ?? 0) > now
        )
          throw new ModelError(409, '模型配置更新中，请稍后再试');
        if (!policy.enabled) throw new ModelError(403, '此业务模块的模型调用已停用');
        if (inputBound > policy.maxInput)
          throw new ModelError(413, '输入内容过长，请缩短上下文后重试');
        const active = db
          .prepare(
            "SELECT COUNT(*) AS n FROM model_audit WHERE module=? AND status='running' AND lease_until>?"
          )
          .get(module, now) as { n: number };
        if (active.n >= policy.concurrency)
          throw new ModelError(429, '模型正在处理其他请求，请稍后再试');
        const recent = db
          .prepare(
            "SELECT COUNT(*) AS n FROM model_audit WHERE module=? AND started>? AND status != 'rejected'"
          )
          .get(module, now - 60000) as { n: number };
        if (recent.n >= policy.rpm) throw new ModelError(429, '调用过于频繁，请稍后再试');
        const spent = db
          .prepare('SELECT COALESCE(SUM(charged),0) AS n FROM model_audit WHERE module=?')
          .get(module) as { n: number };
        const cost = Math.ceil((inputBound + policy.maxOutput) * rate) + 32;
        if (!Number.isSafeInteger(cost) || cost < 0 || spent.n + cost > policy.budget)
          throw new ModelError(429, '此业务模块额度不足，已拒绝新的模型调用，请联系管理员');
        const id = randomUUID();
        db.prepare(
          "INSERT INTO model_audit(id,employee,module,source,model,status,started,reserved,charged,lease_until) VALUES(?,?,?,?,?,'running',?,?,?,?)"
        ).run(
          id,
          employee,
          module,
          source,
          model,
          now,
          cost,
          cost,
          now + (policy.timeout + 30) * 1000
        );
        return { id, policy };
      })
      .immediate();
  }
  function finish(id: string, status: string, input?: number, output?: number, gatewayId?: string) {
    db.prepare(
      'UPDATE model_audit SET status=?,ended=?,input_tokens=?,output_tokens=?,gateway_id=COALESCE(?,gateway_id),lease_until=0 WHERE id=?'
    ).run(status, Date.now(), input ?? null, output ?? null, gatewayId ?? null, id);
  }
  function reconcile(id: string, quota: number) {
    const row = db.prepare('SELECT reserved FROM model_audit WHERE id=?').get(id) as
      | { reserved: number }
      | undefined;
    if (row && Number.isSafeInteger(quota) && quota >= 0)
      db.prepare('UPDATE model_audit SET charged=?,settled=1 WHERE id=?').run(quota, id);
  }
  function logs(page = 1) {
    db.prepare(
      "UPDATE model_audit SET status='interrupted',ended=lease_until WHERE status='running' AND lease_until<?"
    ).run(Date.now());
    return db
      .prepare(
        'SELECT id,employee,module,source,model,status,started,ended,input_tokens,output_tokens,reserved,charged,gateway_id FROM model_audit ORDER BY started DESC LIMIT 30 OFFSET ?'
      )
      .all((page - 1) * 30) as AuditRow[];
  }
  function reject(module: 'ai-chat' | 'connection-test' | 'reputation-analysis', employee: string) {
    let model = '未配置';
    try {
      model = getPolicy(module).model;
    } catch {
      /* Unconfigured module. */
    }
    const now = Date.now();
    db.prepare(
      "INSERT INTO model_audit(id,employee,module,source,model,status,started,ended,reserved,charged,lease_until,settled) VALUES(?,?,?,?,?,'rejected',?,?,0,0,0,1)"
    ).run(
      randomUUID(),
      employee,
      module,
      module === 'ai-chat'
        ? '工作台 AI 对话'
        : module === 'connection-test'
          ? '管理员连接测试'
          : '口碑模型分析',
      model,
      now,
      now
    );
  }
  function spent(module: string) {
    return (
      db
        .prepare('SELECT COALESCE(SUM(charged),0) AS n FROM model_audit WHERE module=?')
        .get(module) as { n: number }
    ).n;
  }
  return {
    db,
    policies,
    getPolicy,
    save,
    reserve,
    finish,
    reconcile,
    logs,
    spent,
    reject,
    acquireAdmin,
    releaseAdmin
  };
}
let instance: ReturnType<typeof openModelStore> | undefined;
export function modelStore() {
  return (instance ??= openModelStore());
}
