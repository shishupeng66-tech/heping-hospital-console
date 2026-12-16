import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
const origin = 'http://localhost:3132';
const runtimePath = 'data/preview/model-ui-runtime.json';
const card = (page: Page) =>
  page
    .locator('[data-slot=card]')
    .filter({ has: page.getByRole('heading', { name: '各 AI 模型表现', exact: true }) });
const bars = (page: Page) => card(page).locator('[data-model-id]');
const openSettings = async (page: Page) => {
  await card(page).getByRole('button', { name: '详情 ›' }).click();
  await expect(page.getByText('展示设置', { exact: true })).toBeVisible();
};
const close = async (page: Page) => {
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
};
test('模型展示：多选、拖动排序、刷新、用户隔离、主题及窄屏', async ({ page, browser }) => {
  const runtime = JSON.parse(readFileSync(runtimePath, 'utf8'));
  const errors: string[] = [],
    writes: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return route.abort();
    if (request.method() !== 'GET' && !url.pathname.startsWith('/api/auth/'))
      writes.push(url.pathname);
    return route.continue();
  });
  const login = async (username: string) => {
    const response = await page.request.post(`${origin}/api/auth/sign-in/username`, {
      headers: { origin },
      data: { username, password: runtime.password }
    });
    expect(response.status()).toBe(200);
  };
  await login(runtime.usernames[0]);
  await page.goto('/dashboard/brand-influence');
  await page.waitForLoadState('networkidle');
  await expect(card(page)).toBeVisible();
  await expect(bars(page)).toHaveCount(8);
  const initialIds = await bars(page).evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute('data-model-id'))
  );
  const metricsBefore = await page.locator('[data-slot=dashboard-metric-value]').allTextContents();
  await bars(page).filter({ hasText: '豆包' }).hover();
  await expect(page.locator('[data-slot=tooltip-content]')).toContainText('命中 1 / 1 份有效样本');
  await expect(page.locator('[data-slot=tooltip-content]')).toContainText('具体版本未提供');
  await bars(page).filter({ hasText: '豆包' }).click();
  await expect(page.getByRole('dialog')).toContainText('豆包 · 监测样本');
  await close(page);
  await openSettings(page);
  await expect(page.getByRole('checkbox')).toHaveCount(12);
  const boxes = page.getByRole('checkbox');
  await boxes.nth(0).uncheck();
  await close(page);
  await expect(bars(page)).toHaveCount(7);
  expect(await page.locator('[data-slot=dashboard-metric-value]').allTextContents()).toEqual(
    metricsBefore
  );
  await page.reload();
  await expect(bars(page)).toHaveCount(7);
  await openSettings(page);
  // Exercise the actual pointer drag sensor, rather than changing stored values directly.
  const handles = page.getByRole('button', { name: /^拖动排序/ });
  const first = await handles.nth(0).getAttribute('aria-label');
  const second = await handles.nth(1).getAttribute('aria-label');
  const from = await handles.nth(0).boundingBox(),
    to = await handles.nth(1).boundingBox();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2 + 6, { steps: 12 });
  await page.mouse.up();
  await expect(handles.nth(0)).toHaveAttribute('aria-label', second!);
  await expect(handles.nth(1)).toHaveAttribute('aria-label', first!);
  await close(page);
  await page.reload();
  await openSettings(page);
  await expect(page.getByRole('button', { name: /^拖动排序/ }).nth(0)).toHaveAttribute(
    'aria-label',
    second!
  );
  // Empty selection is intentional; it must not silently restore defaults.
  const selected = page.getByRole('checkbox', { checked: true });
  while (await selected.count()) await selected.first().uncheck();
  await close(page);
  await expect(bars(page)).toHaveCount(0);
  await expect(page.getByText('尚未选择展示模型，请在详情的展示设置中选择。')).toBeVisible();
  await page.reload();
  await expect(bars(page)).toHaveCount(0);
  // Copy the same local preferences to another login; user B must still receive defaults.
  const preferences = await page.evaluate(() =>
    Object.entries(localStorage).map(([name, value]) => ({ name, value }))
  );
  const other = await browser.newContext({
    storageState: { cookies: [], origins: [{ origin, localStorage: preferences }] }
  });
  const otherPage = await other.newPage();
  const secondLogin = await otherPage.request.post(`${origin}/api/auth/sign-in/username`, {
    headers: { origin },
    data: { username: runtime.usernames[1], password: runtime.password }
  });
  expect(secondLogin.status()).toBe(200);
  await otherPage.goto(`${origin}/dashboard/brand-influence`);
  await expect(bars(otherPage)).toHaveCount(8);
  await other.close();
  await page.reload();
  await expect(bars(page)).toHaveCount(0);
  await openSettings(page);
  await page.getByRole('button', { name: '恢复默认', exact: true }).click();
  await close(page);
  await expect(bars(page)).toHaveCount(8);
  expect(
    await bars(page).evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-model-id')))
  ).toEqual(initialIds);
  for (const theme of ['vercel', 'discord', 'supabase']) {
    await page.context().addCookies([{ name: 'active_theme', value: theme, url: origin }]);
    for (const mode of ['light', 'dark']) {
      await page.evaluate((value) => localStorage.setItem('theme', value), mode);
      await page.reload();
      await expect(bars(page)).toHaveCount(8);
      const style = await bars(page)
        .first()
        .evaluate((node) => ({
          icon: getComputedStyle(node.querySelector('[aria-hidden=true]')!).maskImage,
          chart: getComputedStyle(node).getPropertyValue('--chart-1'),
          theme: document.documentElement.className
        }));
      expect(style.icon).toContain('/model-icons/');
      expect(style.chart).toBeTruthy();
      expect(style.theme).toContain(mode);
    }
  }
  for (const width of [1920, 1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
    ).toBeTruthy();
    await expect(bars(page).first()).toBeVisible();
  }
  expect(writes).toEqual([]);
  expect(errors).toEqual([]);
});
