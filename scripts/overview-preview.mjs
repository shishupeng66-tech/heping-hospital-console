// Isolated technical preview: no Docker, upstream tokens, synchronization or AI.
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import Database from 'better-sqlite3';
import { createLocalAuth, migrateAuth } from '../src/lib/auth/core.ts';
const source = process.env.OVERVIEW_SOURCE_PROJECT;
if (!source) throw new Error('Set OVERVIEW_SOURCE_PROJECT to the read-only stable project.');
const directory = mkdtempSync(join(tmpdir(), 'heping-overview-preview-'));
for (const name of ['auth.sqlite', 'activities.sqlite', 'reputation.sqlite']) {
  const db = new Database(join(source, 'data', name), { readonly: true, fileMustExist: true });
  try { await db.backup(join(directory, name)); } finally { db.close(); }
}
const brand = join(directory, 'brand'); mkdirSync(brand, { mode: 0o700 });
copyFileSync(join(source, 'data/brand-influence/normalized.json'), join(brand, 'normalized.json'));
const port = process.env.OVERVIEW_PREVIEW_PORT || '3120', baseURL = `http://127.0.0.1:${port}`;
const secret = randomBytes(48).toString('base64url'), password = randomBytes(24).toString('base64url');
const auth = createLocalAuth({ databasePath: join(directory, 'auth.sqlite'), baseURL, secret });
await migrateAuth(auth);
for (const [username, role] of [['overview-tech-admin', 'admin'], ['overview-tech-staff', 'user']]) {
  await auth.auth.api.createUser({ body: { name: '总览技术自测', email: `${username}@accounts.invalid`, password, role, data: { username, displayUsername: username, mustChangePassword: false } } });
}
auth.db.close();
const runtime = resolve(process.env.OVERVIEW_RUNTIME_FILE || '../work/overview-preview-runtime.json');
mkdirSync(resolve(runtime, '..'), { recursive: true });
writeFileSync(runtime, JSON.stringify({ directory, port, password, baseURL }), { mode: 0o600 });
const env = { ...process.env, NODE_ENV: 'production', BETTER_AUTH_URL: baseURL, BETTER_AUTH_SECRET: secret,
 AUTH_DATABASE_PATH: join(directory, 'auth.sqlite'), ACTIVITY_DATABASE_PATH: join(directory, 'activities.sqlite'),
 REPUTATION_DATABASE_PATH: join(directory, 'reputation.sqlite'), BRAND_DATA_DIR: brand, ACTIVITY_AUTO_SYNC: 'false',
 MODELS_DATABASE_PATH: join(directory, 'models.sqlite'), MODELS_SECRET_PATH: join(directory, 'gateway-secrets.json'), MODELS_GATEWAY_URL: 'http://127.0.0.1:1', NEXT_PUBLIC_SENTRY_DISABLED: 'true' };
delete env.TENCENT_DOCS_TOKEN;
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', port], { stdio: 'inherit', env });
process.on('SIGINT', () => child.kill('SIGTERM')); process.on('SIGTERM', () => child.kill('SIGTERM'));
child.on('exit', code => process.exit(code || 0));
