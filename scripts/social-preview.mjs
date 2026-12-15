// Isolated social pipeline technical preview. Never opens a source database for writing.
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import Database from 'better-sqlite3';
import { createLocalAuth, migrateAuth } from '../src/lib/auth/core.ts';

const sourceRoot = process.env.SOCIAL_SOURCE_PROJECT;
if (!sourceRoot) throw new Error('Set SOCIAL_SOURCE_PROJECT to the read-only source project.');
const port = process.env.SOCIAL_PREVIEW_PORT || '3118';
const distDir = process.env.SOCIAL_TEST_DIST_DIR || '.next-social-preview';
const runtimeFile = resolve(process.env.SOCIAL_RUNTIME_FILE || '../work/social-preview-runtime.json');
const directory = mkdtempSync(join(tmpdir(), 'heping-social-preview-'));
const authPath = join(directory, 'auth.sqlite');
const copyDatabase = async (name, dest) => {
  const sourcePath = join(sourceRoot, 'data', name);
  if (!existsSync(sourcePath)) return;
  const source = new Database(sourcePath, { readonly: true });
  try { await source.backup(dest); } finally { source.close(); }
};
await copyDatabase('auth.sqlite', authPath);
await copyDatabase('activities.sqlite', join(directory, 'activities.sqlite'));
const baseURL = `http://localhost:${port}`;
const secret = randomBytes(48).toString('base64url');
const password = randomBytes(24).toString('base64url');
const auth = createLocalAuth({ databasePath: authPath, secret, baseURL });
await migrateAuth(auth);
for (const [username, role] of [['social-tech-admin', 'admin'], ['social-tech-staff', 'user']]) {
  await auth.auth.api.createUser({ body: {
    name: '自动导入技术自测', email: `${username}@accounts.invalid`, password, role,
    data: { username, displayUsername: username, mustChangePassword: false }
  } });
}
auth.db.close();
const brand = join(directory, 'brand');
mkdirSync(brand);
copyFileSync(join(sourceRoot, 'data/brand-influence/normalized.json'), join(brand, 'normalized.json'));
mkdirSync(resolve(dirname(runtimeFile)), { recursive: true });
writeFileSync(runtimeFile, JSON.stringify({ password, directory, port }), { mode: 0o600 });
// Keep isolated preview data for manager review. All credentials/data stay outside Git.
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', 'localhost', '--port', port], {
  stdio: 'inherit', env: {
    ...process.env, NODE_ENV: 'production', AUTH_DATABASE_PATH: authPath,
    BETTER_AUTH_SECRET: secret, BETTER_AUTH_URL: baseURL, BRAND_DATA_DIR: brand,
    ACTIVITY_DATABASE_PATH: join(directory, 'activities.sqlite'), ACTIVITY_AUTO_SYNC: 'false',
    REPUTATION_DATABASE_PATH: resolve('data/reputation.sqlite'),
    MODELS_DATABASE_PATH: join(directory, 'models.sqlite'), MODELS_SECRET_PATH: join(directory, 'gateway-secrets.json'),
    MODELS_GATEWAY_URL: 'http://127.0.0.1:1', ACTIVITY_TEST_DIST_DIR: distDir,
    NEXT_PUBLIC_SENTRY_DISABLED: 'true'
  }
});
const stop = () => child.kill('SIGTERM');
process.on('SIGINT', stop); process.on('SIGTERM', stop);
child.on('exit', (code) => process.exit(code || 0));
