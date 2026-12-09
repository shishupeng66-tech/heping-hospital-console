import Database from 'better-sqlite3';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { betterAuth } from 'better-auth';
import { admin, username } from 'better-auth/plugins';
import { getMigrations } from 'better-auth/db/migration';

export function createLocalAuth(options: {
  databasePath: string;
  secret: string;
  baseURL: string;
}) {
  if (options.secret.length < 32)
    throw new Error('BETTER_AUTH_SECRET must contain at least 32 characters');
  mkdirSync(dirname(options.databasePath), { recursive: true, mode: 0o700 });
  const db = new Database(options.databasePath);
  chmodSync(options.databasePath, 0o600);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  const auth = betterAuth({
    appName: '和平医院中控台',
    database: db,
    secret: options.secret,
    baseURL: options.baseURL,
    trustedOrigins: [new URL(options.baseURL).origin],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true
    },
    user: {
      additionalFields: {
        mustChangePassword: { type: 'boolean', defaultValue: true, input: false },
        passwordRevision: { type: 'number', defaultValue: 0, input: false }
      }
    },
    session: { expiresIn: 60 * 60 * 8, updateAge: 60 * 30, cookieCache: { enabled: false } },
    advanced: {
      useSecureCookies: options.baseURL.startsWith('https://'),
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
      ipAddress: { ipAddressHeaders: ['x-internal-client-ip'] }
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 100,
      customRules: { '/sign-in/username': { window: 60, max: 5 } }
    },
    plugins: [
      admin({ defaultRole: 'user', adminRoles: ['admin'] }),
      username({
        minUsernameLength: 2,
        maxUsernameLength: 40,
        usernameValidator: (value) => /^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/.test(value)
      })
    ]
  });
  return { auth, db };
}
export type LocalAuth = ReturnType<typeof createLocalAuth>;

export async function migrateAuth(local: LocalAuth) {
  const migration = await getMigrations(local.auth.options);
  await migration.runMigrations();
  // A database invariant also protects the last active administrator across processes.
  local.db.exec(`CREATE TRIGGER IF NOT EXISTS protect_last_admin_update BEFORE UPDATE ON user
    WHEN OLD.role = 'admin' AND COALESCE(OLD.banned, 0) = 0
    AND (NEW.role != 'admin' OR COALESCE(NEW.banned, 0) != 0)
    AND (SELECT COUNT(*) FROM user WHERE role = 'admin' AND COALESCE(banned, 0) = 0) <= 1
    BEGIN SELECT RAISE(ABORT, 'Cannot remove the last active administrator'); END;
    CREATE TRIGGER IF NOT EXISTS protect_last_admin_delete BEFORE DELETE ON user
    WHEN OLD.role = 'admin' AND COALESCE(OLD.banned, 0) = 0
    AND (SELECT COUNT(*) FROM user WHERE role = 'admin' AND COALESCE(banned, 0) = 0) <= 1
    BEGIN SELECT RAISE(ABORT, 'Cannot delete the last active administrator'); END;`);
}

// Only these Better Auth endpoints are public. All Admin plugin operations run
// through checked employee services; neither sign-up nor alternate auth routes exist.
export function authHttpHandler(local: LocalAuth) {
  return async (request: Request) => {
    const path = new URL(request.url).pathname.replace(/^\/api\/auth/, '');
    const allowed =
      (request.method === 'GET' && path === '/get-session') ||
      (request.method === 'POST' && ['/sign-in/username', '/sign-out'].includes(path));
    if (!allowed) return Response.json({ error: '此认证接口未开放' }, { status: 404 });
    if (
      request.method === 'POST' &&
      request.headers.get('origin') !== new URL(local.auth.options.baseURL as string).origin
    )
      return Response.json({ error: '请求来源无效' }, { status: 403 });
    const headers = new Headers(request.headers);
    // Single local/LAN pilot: use one non-spoofable shared login bucket. Never
    // trust a browser-supplied X-Forwarded-For to bypass the official limiter.
    headers.set('x-internal-client-ip', '127.0.0.1');
    return local.auth.handler(new Request(request, { headers }));
  };
}
