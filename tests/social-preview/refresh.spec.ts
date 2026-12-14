import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
test('隔离预览每30秒只读刷新，业务页面保持现状且无分析请求', async ({ page }) => {
  const origin = 'http://localhost:3118';
  const runtime = JSON.parse(readFileSync('../work/social-preview-runtime.json', 'utf8'));
  expect(
    (
      await page.request.post('/api/auth/sign-in/username', {
        headers: { origin },
        data: { username: 'social-tech-admin', password: runtime.password }
      })
    ).ok()
  ).toBeTruthy();
  const errors: string[] = [],
    external: string[] = [],
    writes: string[] = [];
  let reads = 0;
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/reputation' && request.method() === 'GET')
      reads++;
  });
  await page.route('**/*', (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      external.push(url.origin);
      return route.abort();
    }
    if (request.method() !== 'GET' && url.pathname.startsWith('/api/')) {
      writes.push(url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  await page.goto('/dashboard/reputation/douyin');
  await expect(page.locator('[data-slot=reputation-dashboard]')).toBeVisible();
  const payload = await (await page.request.get('/api/reputation')).json();
  expect(payload.posts).toHaveLength(40);
  expect(payload.comments).toHaveLength(184);
  const before = reads;
  await expect.poll(() => reads, { timeout: 40000, intervals: [1000] }).toBeGreaterThan(before);
  await page.reload();
  await expect(page.locator('[data-slot=reputation-dashboard]')).toBeVisible();
  await page.goto('/dashboard/activities');
  await expect(page.getByRole('heading', { name: '年度目标完成情况', exact: true })).toBeVisible();
  await page.goto('/dashboard/brand-influence');
  await expect(page.getByRole('heading', { name: '行业声量份额', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  expect(writes).toEqual([]);
});
