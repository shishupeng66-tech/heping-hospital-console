import { randomUUID } from 'node:crypto';
import { mkdirSync, rmdirSync } from 'node:fs';
import { z } from 'zod';
import type { LocalAuth } from './core.ts';
import { AccessError, getAdministrator, getIdentity } from './access.ts';

export const passwordSchema = z.string().min(12, '密码至少 12 位').max(128, '密码最多 128 位');
export const employeeSchema = z
  .object({
    username: z
      .string()
      .trim()
      .toLowerCase()
      .min(2)
      .max(40)
      .regex(/^[a-z0-9][a-z0-9_.-]+$/, '用户名/工号仅支持字母、数字、点、下划线及短横线'),
    name: z.string().trim().min(1).max(80),
    role: z.enum(['admin', 'user'])
  })
  .strict();
const createSchema = employeeSchema.extend({ password: passwordSchema });

function preventSelfLockout(actorId: string, userId: string, restricted: boolean) {
  if (actorId === userId && restricted) throw new AccessError(409, '不能停用或降级当前管理员账号');
}

export function accountService(local: LocalAuth) {
  const { auth, db } = local;
  async function revoke(userId: string, headers: Headers) {
    await auth.api.revokeUserSessions({ headers, body: { userId } });
  }
  function target(userId: string) {
    const user = db.prepare('SELECT id, role, banned FROM user WHERE id = ?').get(userId) as
      | { id: string; role: string; banned: number }
      | undefined;
    if (!user) throw new AccessError(404, '员工不存在');
    return user;
  }
  return {
    async list(headers: Headers, search = '', page = 1) {
      await getAdministrator(local, headers);
      const limit = 20;
      const term = `%${search.slice(0, 80)}%`;
      const rows = db
        .prepare(
          'SELECT id, username, name, role, banned, mustChangePassword FROM user WHERE name LIKE ? OR username LIKE ? ORDER BY createdAt DESC, id LIMIT ? OFFSET ?'
        )
        .all(term, term, limit, (page - 1) * limit) as {
        id: string;
        username: string;
        name: string;
        role: 'admin' | 'user';
        banned: number;
        mustChangePassword: number;
      }[];
      const total = db
        .prepare('SELECT count(*) AS count FROM user WHERE name LIKE ? OR username LIKE ?')
        .get(term, term) as { count: number };
      return {
        users: rows.map((row) => ({
          ...row,
          banned: !!row.banned,
          mustChangePassword: !!row.mustChangePassword
        })),
        total: total.count
      };
    },
    async create(headers: Headers, input: unknown) {
      await getAdministrator(local, headers);
      const value = createSchema.parse(input);
      return auth.api.createUser({
        headers,
        body: {
          name: value.name,
          email: `${randomUUID()}@accounts.invalid`,
          password: value.password,
          role: value.role,
          data: {
            username: value.username,
            displayUsername: value.username,
            mustChangePassword: true
          }
        }
      });
    },
    async update(headers: Headers, userId: string, input: unknown) {
      const actor = await getAdministrator(local, headers);
      const value = employeeSchema.parse(input);
      target(userId);
      preventSelfLockout(actor.user.id, userId, value.role !== 'admin');
      // All changes invalidate existing sessions. Use the official Admin APIs;
      // username is normalized and unique at the database layer as well.
      await auth.api.adminUpdateUser({
        headers,
        body: {
          userId,
          data: { name: value.name, username: value.username, displayUsername: value.username }
        }
      });
      await auth.api.setRole({ headers, body: { userId, role: value.role } });
      await revoke(userId, headers);
    },
    async resetPassword(headers: Headers, userId: string, input: unknown) {
      const actor = await getAdministrator(local, headers);
      const { password } = z.object({ password: passwordSchema }).strict().parse(input);
      target(userId);
      if (actor.user.id === userId) throw new AccessError(409, '请在个人资料中修改自己的密码');
      db.prepare(
        'UPDATE user SET mustChangePassword = 1, passwordRevision = passwordRevision + 1 WHERE id = ?'
      ).run(userId);
      await revoke(userId, headers);
      await auth.api.setUserPassword({ headers, body: { userId, newPassword: password } });
      // A concurrent old-password change must not clear this reset requirement.
      db.prepare(
        'UPDATE user SET mustChangePassword = 1, passwordRevision = passwordRevision + 1 WHERE id = ?'
      ).run(userId);
      await revoke(userId, headers);
    },
    async setEnabled(headers: Headers, userId: string, enabled: boolean) {
      const actor = await getAdministrator(local, headers);
      target(userId);
      preventSelfLockout(actor.user.id, userId, !enabled);
      if (enabled) await auth.api.unbanUser({ headers, body: { userId } });
      else await auth.api.banUser({ headers, body: { userId, banReason: '管理员停用账号' } });
      await revoke(userId, headers);
    },
    async changePassword(headers: Headers, input: unknown) {
      const identity = await getIdentity(local, headers, true);
      const value = z
        .object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema })
        .strict()
        .refine((v) => v.currentPassword !== v.newPassword, '新密码不能与原密码相同')
        .parse(input);
      const response = await auth.api.changePassword({
        headers,
        body: { ...value, revokeOtherSessions: true },
        asResponse: true
      });
      if (response.ok)
        db.prepare(
          'UPDATE user SET mustChangePassword = 0 WHERE id = ? AND passwordRevision = ?'
        ).run(identity.user.id, identity.user.passwordRevision);
      return response;
    },
    async initialize(input: unknown) {
      const value = createSchema.parse(input);
      const lock = `${db.name}.initialize-lock`;
      try {
        mkdirSync(lock, { mode: 0o700 });
      } catch {
        throw new Error('初始化正在运行，请勿重复执行');
      }
      try {
        const count = db.prepare('SELECT COUNT(*) AS count FROM user').get() as { count: number };
        if (count.count) throw new Error('已有账号，禁止再次初始化');
        // Official server-only bootstrap API; no public endpoint or default password.
        return await auth.api.createUser({
          body: {
            name: value.name,
            email: `${randomUUID()}@accounts.invalid`,
            password: value.password,
            role: 'admin',
            data: {
              username: value.username,
              displayUsername: value.username,
              mustChangePassword: true
            }
          }
        });
      } finally {
        rmdirSync(lock);
      }
    }
  };
}
