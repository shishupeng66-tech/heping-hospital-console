import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { THEMES } from '../../src/components/themes/theme.config';
test('10主题明暗模式、响应式无溢出，统一原有卡片皮肤', async ({ page }) => {
  const { password } = JSON.parse(readFileSync('../work/reputation-e2e-runtime.json', 'utf8'));
  await page.request.post('/api/auth/sign-in/username', {
    headers: { origin: 'http://localhost:3104' },
    data: { username: 'brand-admin', password }
  });
  await page.addInitScript(() => {
    if (!localStorage.getItem('theme')) localStorage.setItem('theme', 'light');
  });
  await page.goto('/dashboard/reputation/xiaohongshu');
  const results = [];
  const path =
    '/Users/zhiqian/Documents/ChatGPT/医院私域服务器搭建/outputs/brand-reputation-v1/themes';
  mkdirSync(path, { recursive: true });
  for (const theme of THEMES) {
    await page.locator('#theme-selector').click();
    await page.getByRole('option', { name: theme.name, exact: true }).click();
    for (const mode of ['light', 'dark']) {
      if (
        (await page.locator('html').evaluate((el) => el.classList.contains('dark'))) !==
        (mode === 'dark')
      )
        await page.getByRole('button', { name: '切换深色模式', exact: true }).click();
      const style = await page.locator('[data-slot=reputation-dashboard]').evaluate((root) => {
        const panel = root.querySelectorAll('[data-slot=card]')[4],
          metric = root.querySelector('[data-slot=card]')!,
          g = getComputedStyle(panel);
        return {
          panel: g.backgroundColor,
          gradient: g.backgroundImage,
          fg: g.color,
          metric: getComputedStyle(metric).backgroundImage,
          localDark: root.classList.contains('dark'),
          overflow: document.documentElement.scrollWidth > innerWidth + 1
        };
      });
      expect(style.localDark).toBe(false);
      expect(style.overflow).toBe(false);
      expect(style.metric).not.toBe('none');
      expect(style.fg).not.toBe(style.panel);
      results.push({ theme: theme.value, mode, ...style });
      if (['vercel', 'claude'].includes(theme.value))
        await page.screenshot({ path: `${path}/${theme.value}-${mode}.png` });
    }
  }
  expect(new Set(results.map((r) => r.panel)).size).toBeGreaterThan(5);
  writeFileSync(`${path}/校验.json`, JSON.stringify(results, null, 2), { mode: 0o600 });
});
