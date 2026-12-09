import type { LocalAuth } from './core.ts';

export class AccessError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export async function getIdentity(local: LocalAuth, headers: Headers, allowPasswordChange = false) {
  const session = await local.auth.api.getSession({ headers, query: { disableCookieCache: true } });
  if (!session) throw new AccessError(401, '请先登录');
  const user = local.db
    .prepare(
      'SELECT id, name, username, role, banned, mustChangePassword, passwordRevision FROM user WHERE id = ?'
    )
    .get(session.user.id) as
    | {
        id: string;
        name: string;
        username: string;
        role: string;
        banned: number;
        mustChangePassword: number;
        passwordRevision: number;
      }
    | undefined;
  if (!user || user.banned) throw new AccessError(401, '账号已停用或会话已失效');
  if (user.mustChangePassword && !allowPasswordChange)
    throw new AccessError(403, 'PASSWORD_CHANGE_REQUIRED');
  return { session, user };
}
export async function getAdministrator(local: LocalAuth, headers: Headers) {
  const identity = await getIdentity(local, headers);
  if (identity.user.role !== 'admin') throw new AccessError(403, '仅管理员可以管理员工账号');
  return identity;
}
export function checkOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const expected = new URL(process.env.BETTER_AUTH_URL || 'http://localhost:3000').origin;
  if (origin !== expected) throw new AccessError(403, '请求来源无效');
}
export function errorResponse(error: unknown) {
  if (error instanceof AccessError)
    return Response.json({ error: error.message }, { status: error.status });
  // Do not expose database errors, passwords, cookies or authentication internals.
  return Response.json({ error: '操作失败，请检查输入或稍后重试' }, { status: 400 });
}
