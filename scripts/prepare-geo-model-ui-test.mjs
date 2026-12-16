// Explicit test preparation; refuses the production auth database and non-preview origins.
// Run using Node (better-sqlite3's native binding is not supported by all Bun releases).
import { createLocalAuth } from '../src/lib/auth/core.ts';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
const directory = resolve('data/preview');
const databasePath = resolve(process.env.AUTH_DATABASE_PATH || '');
if (!databasePath.startsWith(directory + '/') || process.env.BETTER_AUTH_URL !== 'http://localhost:3132')
  throw new Error('Requires an existing isolated 3132 preview with auth database under data/preview.');
const auth = createLocalAuth({ databasePath, secret: process.env.BETTER_AUTH_SECRET, baseURL: process.env.BETTER_AUTH_URL });
const suffix = randomBytes(5).toString('hex'), password = randomBytes(24).toString('base64url');
const usernames = ['a', 'b'].map((value) => `geo-model-${suffix}-${value}`);
for (const username of usernames) await auth.auth.api.createUser({ body: {
  name: '模型图表技术测试', email: `${username}@accounts.invalid`, password, role: 'user',
  data: { username, displayUsername: username, mustChangePassword: false }
} });
auth.db.close();
mkdirSync(directory, { recursive: true });
writeFileSync(resolve(directory, 'model-ui-runtime.json'), JSON.stringify({ usernames, password }), { mode: 0o600 });
console.log('Temporary preview-only accounts ready; no production database opened.');
