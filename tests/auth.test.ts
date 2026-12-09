import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createLocalAuth, migrateAuth, authHttpHandler } from '../src/lib/auth/core.ts';
import { accountService } from '../src/lib/auth/accounts.ts';
import { getIdentity, getAdministrator, AccessError } from '../src/lib/auth/access.ts';

const password = () => randomBytes(24).toString('base64url');
const origin = 'http://localhost:3999';
function cookieHeaders(response: Response) {
  const cookies = response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  return new Headers({ cookie: cookies, origin });
}

test('本地认证与员工生命周期', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'hospital-auth-'));
  const local = createLocalAuth({
    databasePath: join(directory, 'auth.sqlite'),
    secret: password() + password(),
    baseURL: origin
  });
  const service = accountService(local);
  const handler = authHttpHandler(local);
  await migrateAuth(local);
  let adminHeaders: Headers;
  let adminId = '';
  let staffHeaders: Headers;
  let staffId = '';
  const adminInitial = password(),
    adminNew = password(),
    staffInitial = password(),
    staffNew = password();
  const request = (path: string, body: unknown, headers: HeadersInit = {}) =>
    handler(
      new Request(origin + '/api/auth' + path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          origin,
          ...Object.fromEntries(new Headers(headers))
        },
        body: JSON.stringify(body)
      })
    );
  const clearRate = () => local.db.exec('DELETE FROM rateLimit');
  const signIn = async (username: string, pw: string) => {
    clearRate();
    return request('/sign-in/username', { username, password: pw });
  };
  try {
    await t.test('禁止公开注册、第三方认证、直接 Admin 和邮箱登录接口', async () => {
      for (const path of [
        '/sign-up/email',
        '/sign-in/email',
        '/sign-in/social',
        '/admin/create-user',
        '/update-user',
        '/change-password',
        '/delete-user',
        '/request-password-reset'
      ])
        assert.equal((await request(path, {})).status, 404, path);
      const response = await local.auth.handler(
        new Request(origin + '/api/auth/sign-up/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', origin },
          body: JSON.stringify({
            name: '公开用户',
            email: 'test@example.com',
            password: password()
          })
        })
      );
      assert.ok(response.status >= 400);
      assert.equal(
        (local.db.prepare('SELECT COUNT(*) AS n FROM user').get() as { n: number }).n,
        0
      );
    });
    await t.test('安全初始化仅允许一次，没有默认密码', async () => {
      const result = await service.initialize({
        username: 'ADMIN001',
        name: '管理员',
        password: adminInitial,
        role: 'admin'
      });
      adminId = result.user.id;
      await assert.rejects(
        service.initialize({
          username: 'another',
          name: '重复',
          password: password(),
          role: 'admin'
        }),
        /禁止再次初始化/
      );
      assert.throws(
        () => local.db.prepare('UPDATE user SET banned = 1 WHERE id = ?').run(adminId),
        /last active administrator/
      );
      assert.throws(
        () => local.db.prepare('DELETE FROM user WHERE id = ?').run(adminId),
        /last active administrator/
      );
    });
    await t.test('用户名不区分大小写，Cookie 安全属性，强制首次改密', async () => {
      const response = await signIn('admin001', adminInitial);
      assert.equal(response.status, 200);
      const cookie = response.headers.get('set-cookie') || '';
      assert.match(cookie, /HttpOnly/i);
      assert.match(cookie, /SameSite=Lax/i);
      adminHeaders = cookieHeaders(response);
      await assert.rejects(getAdministrator(local, adminHeaders), /PASSWORD_CHANGE_REQUIRED/);
      const wrong = await service.changePassword(adminHeaders, {
        currentPassword: password(),
        newPassword: adminNew
      });
      assert.ok(wrong.status >= 400);
      await assert.rejects(getIdentity(local, adminHeaders), /PASSWORD_CHANGE_REQUIRED/);
      const changed = await service.changePassword(adminHeaders, {
        currentPassword: adminInitial,
        newPassword: adminNew
      });
      assert.equal(changed.status, 200);
      if (changed.headers.getSetCookie().length) adminHeaders = cookieHeaders(changed);
      assert.equal((await getAdministrator(local, adminHeaders)).user.id, adminId);
      assert.ok((await signIn('admin001', adminInitial)).status >= 400);
    });
    await t.test('管理员创建员工、持久化哈希，不要求真实联系方式', async () => {
      const result = await service.create(adminHeaders, {
        username: 'EMP001',
        name: '品牌员工',
        password: staffInitial,
        role: 'user'
      });
      staffId = result.user.id;
      const record = local.db
        .prepare('SELECT email, username, mustChangePassword FROM user WHERE id = ?')
        .get(staffId) as { email: string; username: string; mustChangePassword: number };
      assert.match(record.email, /@accounts\.invalid$/);
      assert.equal(record.username, 'emp001');
      assert.equal(record.mustChangePassword, 1);
      const account = local.db
        .prepare('SELECT password FROM account WHERE userId = ?')
        .get(staffId) as { password: string };
      assert.notEqual(account.password, staffInitial);
      await assert.rejects(
        service.create(adminHeaders, {
          username: 'emp001',
          name: '重复员工',
          password: password(),
          role: 'user'
        })
      );
      await assert.rejects(
        service.create(adminHeaders, {
          username: 'short',
          name: '弱密码',
          password: 'short',
          role: 'user'
        })
      );
      await assert.rejects(
        service.create(adminHeaders, {
          username: 'extra',
          name: '篡改字段',
          password: password(),
          role: 'user',
          mustChangePassword: false
        })
      );
      assert.equal((await service.list(adminHeaders, 'EMP', 1)).users.length, 1);
    });
    await t.test('未登录及普通员工不能管理员工，首次改密前不能访问业务', async () => {
      const login = await signIn('emp001', staffInitial);
      assert.equal(login.status, 200);
      staffHeaders = cookieHeaders(login);
      await assert.rejects(getIdentity(local, staffHeaders), /PASSWORD_CHANGE_REQUIRED/);
      const changed = await service.changePassword(staffHeaders, {
        currentPassword: staffInitial,
        newPassword: staffNew
      });
      assert.equal(changed.status, 200);
      if (changed.headers.getSetCookie().length) staffHeaders = cookieHeaders(changed);
      await assert.rejects(
        service.list(new Headers()),
        (e) => e instanceof AccessError && e.status === 401
      );
      await assert.rejects(
        service.list(staffHeaders),
        (e) => e instanceof AccessError && e.status === 403
      );
      await assert.rejects(
        service.create(staffHeaders, {
          username: 'hacker',
          name: '篡权',
          password: password(),
          role: 'admin'
        })
      );
      await assert.rejects(
        service.update(staffHeaders, staffId, { username: 'emp001', name: '篡权', role: 'admin' })
      );
      await assert.rejects(service.resetPassword(staffHeaders, adminId, { password: password() }));
      await assert.rejects(service.setEnabled(staffHeaders, adminId, false));
    });
    await t.test('修改资料、工号、角色会撤销旧会话', async () => {
      await service.update(adminHeaders, staffId, {
        username: 'emp002',
        name: '员工新姓名',
        role: 'admin'
      });
      await assert.rejects(getIdentity(local, staffHeaders));
      assert.ok((await signIn('emp001', staffNew)).status >= 400);
      staffHeaders = cookieHeaders(await signIn('emp002', staffNew));
      assert.equal((await getAdministrator(local, staffHeaders)).user.name, '员工新姓名');
      await service.update(adminHeaders, staffId, {
        username: 'emp002',
        name: '员工新姓名',
        role: 'user'
      });
      await assert.rejects(getIdentity(local, staffHeaders));
    });
    await t.test('重置密码撤销所有会话，并再次强制改密', async () => {
      staffHeaders = cookieHeaders(await signIn('emp002', staffNew));
      const temporary = password();
      await service.resetPassword(adminHeaders, staffId, { password: temporary });
      await assert.rejects(getIdentity(local, staffHeaders));
      assert.ok((await signIn('emp002', staffNew)).status >= 400);
      staffHeaders = cookieHeaders(await signIn('emp002', temporary));
      await assert.rejects(getIdentity(local, staffHeaders), /PASSWORD_CHANGE_REQUIRED/);
      const other = cookieHeaders(await signIn('emp002', temporary));
      const changed = await service.changePassword(staffHeaders, {
        currentPassword: temporary,
        newPassword: staffNew
      });
      assert.equal(changed.status, 200);
      if (changed.headers.getSetCookie().length) staffHeaders = cookieHeaders(changed);
      await assert.rejects(getIdentity(local, other));
    });
    await t.test('停用禁止登录并立即撤销会话，启用不会恢复旧会话', async () => {
      await service.setEnabled(adminHeaders, staffId, false);
      await assert.rejects(getIdentity(local, staffHeaders));
      assert.ok((await signIn('emp002', staffNew)).status >= 400);
      await service.setEnabled(adminHeaders, staffId, true);
      await assert.rejects(getIdentity(local, staffHeaders));
      assert.equal((await signIn('emp002', staffNew)).status, 200);
      await assert.rejects(service.setEnabled(adminHeaders, adminId, false), /当前管理员/);
      await assert.rejects(
        service.update(adminHeaders, adminId, {
          username: 'admin001',
          name: '管理员',
          role: 'user'
        }),
        /当前管理员/
      );
    });
    await t.test('官方登录限流不可用伪造 IP 绕过，并持久化到本地数据库', async () => {
      clearRate();
      for (let i = 0; i < 5; i++) {
        const response = await request(
          '/sign-in/username',
          { username: 'nobody', password: password() },
          { 'x-forwarded-for': `10.0.0.${i}`, 'x-internal-client-ip': `10.0.0.${i}` }
        );
        assert.notEqual(response.status, 429);
      }
      assert.equal(
        (
          await request(
            '/sign-in/username',
            { username: 'admin001', password: adminNew },
            { 'x-forwarded-for': '8.8.8.8' }
          )
        ).status,
        429
      );
      const another = createLocalAuth({
        databasePath: join(directory, 'auth.sqlite'),
        secret: local.auth.options.secret!,
        baseURL: origin
      });
      assert.equal(
        (
          await authHttpHandler(another)(
            new Request(origin + '/api/auth/sign-in/username', {
              method: 'POST',
              headers: { origin, 'Content-Type': 'application/json' },
              body: JSON.stringify({ username: 'admin001', password: adminNew })
            })
          )
        ).status,
        429
      );
      another.db.close();
    });
    await t.test('跨站登录被拒绝，注销后会话失效', async () => {
      clearRate();
      const foreign = await request(
        '/sign-in/username',
        { username: 'admin001', password: adminNew },
        { origin: 'http://evil.invalid' }
      );
      assert.ok(foreign.status >= 400);
      const response = await request('/sign-out', {}, adminHeaders);
      assert.equal(response.status, 200);
      await assert.rejects(getIdentity(local, adminHeaders));
    });
  } finally {
    local.db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
