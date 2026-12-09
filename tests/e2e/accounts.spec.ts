import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createLocalAuth } from '../../src/lib/auth/core';
import { accountService } from '../../src/lib/auth/accounts';
const password = () => randomBytes(24).toString('base64url');
test('完整员工管理 UI 和服务端权限', async ({ page, browser }) => {
  const runtime = JSON.parse(readFileSync('../work/e2e-runtime.json', 'utf8'));
  const local = createLocalAuth({ ...runtime, baseURL: 'http://localhost:3100' });
  const adminInitial = password(),
    adminPassword = password(),
    employeeInitial = password(),
    employeePassword = password(),
    resetPassword = password();
  await accountService(local).initialize({
    username: 'ui-admin',
    name: '界面管理员',
    password: adminInitial,
    role: 'admin'
  });
  local.db.close();
  const login = async (target: typeof page, username: string, pw: string) => {
    // Rate-limit behavior has its own persistent-database test. Reset only this isolated test DB between UI journeys.
    const testDb = createLocalAuth({ ...runtime, baseURL: 'http://localhost:3100' });
    testDb.db.exec('DELETE FROM rateLimit');
    testDb.db.close();
    await target.goto('/auth/sign-in');
    await target.getByLabel(/^用户名或工号/).fill(username);
    await target.getByLabel(/^密码/).fill(pw);
    await target.getByRole('button', { name: '登录', exact: true }).click();
  };
  const change = async (target: typeof page, current: string, next: string) => {
    await expect(target).toHaveURL(/auth\/change-password/);
    await target.getByLabel(/^当前密码/).fill(current);
    await target.getByLabel(/^新密码/).fill(next);
    await target.getByLabel(/^确认新密码/).fill(next);
    await target.getByRole('button', { name: '修改密码', exact: true }).click();
    await expect(target).toHaveURL(/auth\/sign-in/);
  };
  await test.step('注册 API 和网页均关闭，未登录 API 返回401', async () => {
    expect(
      (
        await page.request.post('/api/auth/sign-up/email', {
          data: {},
          headers: { origin: 'http://localhost:3100' }
        })
      ).status()
    ).toBe(404);
    expect((await page.request.post('/api/auth/admin/create-user', { data: {} })).status()).toBe(
      404
    );
    expect((await page.request.get('/api/employees')).status()).toBe(401);
    await page.goto('/auth/sign-up');
    await expect(page.getByText('Sign up', { exact: true })).toHaveCount(0);
  });
  await test.step('首次登录仅允许改密，业务 API 拒绝访问', async () => {
    await login(page, 'ui-admin', adminInitial);
    await expect(page).toHaveURL(/auth\/change-password/);
    expect((await page.request.get('/api/products')).status()).toBe(403);
    await change(page, adminInitial, adminPassword);
    await login(page, 'ui-admin', adminPassword);
    await expect(page).toHaveURL(/dashboard\/overview/);
  });
  await page.goto('/dashboard/system/employees');
  await expect(page.getByRole('heading', { name: '员工管理', exact: true })).toBeVisible();
  await test.step('复用原 UI 创建员工', async () => {
    await page.getByRole('button', { name: '创建员工', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(/^姓名/).fill('品牌测试员工');
    await dialog.getByLabel(/^用户名或工号/).fill('brand001');
    await dialog.getByLabel(/^初始密码/).fill(employeeInitial);
    await dialog.getByRole('button', { name: '确认', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('row').filter({ hasText: 'brand001' })).toBeVisible();
  });
  const staffContext = await browser.newContext({ baseURL: 'http://localhost:3100' });
  const staff = await staffContext.newPage();
  await test.step('员工首次改密后无系统管理权限', async () => {
    await login(staff, 'brand001', employeeInitial);
    await change(staff, employeeInitial, employeePassword);
    await login(staff, 'brand001', employeePassword);
    await expect(staff).toHaveURL(/dashboard\/overview/);
    expect((await staff.request.get('http://localhost:3100/api/employees')).status()).toBe(403);
    expect(
      (
        await staff.request.post('http://localhost:3100/api/employees', {
          headers: { origin: 'http://localhost:3100' },
          data: { username: 'bad', name: '坏', password: password(), role: 'admin' }
        })
      ).status()
    ).toBe(403);
    await staff.goto('http://localhost:3100/dashboard/system/employees');
    await expect(staff).toHaveURL(/dashboard\/overview/);
  });
  let row = page.getByRole('row').filter({ hasText: 'brand001' });
  await test.step('修改资料和角色，旧会话失效', async () => {
    await row.getByRole('button', { name: '编辑', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(/^姓名/).fill('品牌更新员工');
    await dialog.getByRole('combobox').click();
    await page.getByRole('option', { name: '管理员', exact: true }).click();
    await dialog.getByRole('button', { name: '确认', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(row).toContainText('品牌更新员工');
    await expect(row).toContainText('管理员');
    expect((await staff.request.get('http://localhost:3100/api/products')).status()).toBe(401);
    await login(staff, 'brand001', employeePassword);
    await expect(staff).toHaveURL(/dashboard\/overview/);
    expect((await staff.request.get('http://localhost:3100/api/employees')).status()).toBe(200);
  });
  await test.step('停用立即失效，启用后可重新登录', async () => {
    await row.getByRole('button', { name: '停用', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '确认', exact: true }).click();
    await expect(row).toContainText('已停用');
    expect((await staff.request.get('http://localhost:3100/api/products')).status()).toBe(401);
    await row.getByRole('button', { name: '启用', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '确认', exact: true }).click();
    await expect(row).toContainText('已启用');
  });
  await test.step('重置密码要求下一次登录改密', async () => {
    await row.getByRole('button', { name: '重置密码', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(/^临时新密码/).fill(resetPassword);
    await dialog.getByRole('button', { name: '确认', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(row).toContainText('待首次改密');
    await login(staff, 'brand001', resetPassword);
    await change(staff, resetPassword, password());
  });
  await test.step('中文导航、总览和设置', async () => {
    await page.goto('/dashboard/overview');
    await expect(page.getByRole('heading', { name: '欢迎回来', exact: true })).toBeVisible();
    await expect(page.getByText('新增客户', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('近期销售', { exact: true })).toBeVisible();
    await page.goto('/dashboard/settings/appearance');
    await expect(page.getByRole('navigation', { name: '面包屑导航' })).toContainText('外观');
    await expect(page.getByText('显示模式', { exact: true })).toBeVisible();
    await page.goto('/dashboard/settings/account');
    await expect(page.getByText('简体中文', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('北京时间（中国标准时间）', { exact: true }).first()).toBeVisible();
  });
  await test.step('中文表格筛选保留原有接口枚举', async () => {
    await page.goto('/dashboard/product');
    await expect(page.getByRole('columnheader', { name: '分类', exact: true })).toBeVisible();
    await page
      .getByRole('button', { name: '分类', exact: true })
      .and(page.locator('[data-slot=faceted-trigger]'))
      .click();
    await page.getByRole('option', { name: '电子产品', exact: true }).click();
    await expect(page).toHaveURL(/Electronics/);
    await page.keyboard.press('Escape');
    await expect(page.getByText(/第 1 页，共/)).toBeVisible();
    await expect(page.getByRole('table')).toContainText('电子产品');
    const products = await (await page.request.get('/api/products?categories=Electronics')).json();
    expect(
      products.products.every((product: { category: string }) => product.category === 'Electronics')
    ).toBe(true);
    const response = await page.request.get('/api/users?roles=Developer');
    expect(response.status()).toBe(200);
    const data = await response.json();
    expect(data.users.every((user: { role: string }) => user.role === 'Developer')).toBe(true);
    await page.goto('/dashboard/users');
    await expect(page.getByRole('columnheader', { name: '状态', exact: true })).toBeVisible();
    await expect(page.getByRole('table')).not.toContainText('Inactive');
  });
  await test.step('中文日历和任务看板', async () => {
    await page.goto('/dashboard/forms/basic');
    await page.getByLabel('出生日期', { exact: true }).click();
    await expect(page.getByRole('button', { name: '下个月', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '上个月', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.goto('/dashboard/kanban');
    await expect(page.getByText('待处理', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('高优先级', { exact: true }).first()).toBeVisible();
  });
  await staffContext.close();
});
