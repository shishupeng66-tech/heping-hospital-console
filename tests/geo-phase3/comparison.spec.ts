import { test, expect } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { THEMES } from '../../src/components/themes/theme.config';

const output = resolve('../work/phase3-geo-v2');
const origin = 'http://localhost:3113';

test('正式第二阶段活动页与总览、GEO三主题明暗实际视觉对照', async ({ page }) => {
  expect(execFileSync('git', ['merge-base', '--is-ancestor', '11b6a70', 'HEAD']).length).toBe(0);
  const runtime = JSON.parse(readFileSync('../work/geo-phase3-runtime.json', 'utf8'));
  expect(
    (
      await page.request.post('/api/auth/sign-in/username', {
        headers: { origin },
        data: { username: 'geo-phase3-admin', password: runtime.password }
      })
    ).ok()
  ).toBeTruthy();
  await page.context().addCookies([{ name: 'sidebar_state', value: 'true', url: origin }]);
  await page.addInitScript(() => {
    if (!localStorage.getItem('theme')) localStorage.setItem('theme', 'light');
  });
  const errors: string[] = [],
    external: string[] = [],
    results = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      external.push(url.origin);
      return route.abort();
    }
    return route.continue();
  });
  mkdirSync(`${output}/screenshots`, { recursive: true });
  await page.goto('/dashboard/brand-influence');
  for (const [id, name] of [
    ['vercel', THEMES.find((theme) => theme.value === 'vercel')!.name],
    ['discord', '蓝紫'],
    ['supabase', '翡翠绿']
  ]) {
    await page.locator('#theme-selector').click();
    await page.getByRole('option', { name, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', id);
    for (const mode of ['light', 'dark']) {
      if (
        (await page.locator('html').evaluate((el) => el.classList.contains('dark'))) !==
        (mode === 'dark')
      )
        await page.getByRole('button', { name: '切换深色模式', exact: true }).click();
      await page.waitForTimeout(500);
      for (const [key, path] of [
        ['overview', '/dashboard/overview'],
        ['activities-phase2', '/dashboard/activities'],
        ['geo', '/dashboard/brand-influence']
      ]) {
        await page.goto(path);
        if (key === 'overview') {
          await expect(page.getByText('总收入', { exact: true })).toBeVisible();
          await expect(page.getByText('设备分布', { exact: true })).toBeVisible();
          await expect(page.getByText('近期销售', { exact: true })).toBeVisible();
        } else if (key === 'activities-phase2') {
          await expect(
            page.getByRole('heading', { name: '年度目标完成情况', exact: true })
          ).toBeVisible();
          await expect(
            page.getByRole('heading', { name: '科室活动贡献', exact: true })
          ).toBeVisible();
          await expect(
            page.getByRole('heading', { name: '年度月度趋势', exact: true })
          ).toBeVisible();
        } else {
          await expect(
            page.getByRole('heading', { name: '自身品牌可见度趋势', exact: true })
          ).toBeVisible();
          const paints = await page.locator('[data-slot=brand-dashboard]').evaluate((root) => {
            const cards = [...root.querySelectorAll('[data-slot=card]')];
            const modelChart = cards.find(
              (card) => card.querySelector('h2')?.textContent === '各 AI 平台表现'
            )!;
            const comparison = cards.find(
              (card) => card.querySelector('h2')?.textContent === '同行 AI 提及率对比'
            )!;
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 1;
            const ctx = canvas.getContext('2d')!;
            const rgb = (color: string) => {
              ctx.clearRect(0, 0, 1, 1);
              ctx.fillStyle = color;
              ctx.fillRect(0, 0, 1, 1);
              return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',');
            };
            const primary = getComputedStyle(root).getPropertyValue('--chart-1');
            const bar = comparison.querySelector(
              'ol li:first-child button > span:last-child > span'
            )!;
            const modelBar = modelChart.querySelector(
              '[data-mention-rate="100"] span[style*="height"]'
            )!;
            return {
              primary: rgb(primary),
              ownBar: rgb(getComputedStyle(bar).backgroundColor),
              modelGradient: getComputedStyle(modelBar).backgroundImage,
              heroGradient: getComputedStyle(cards[0]).backgroundImage,
              heroFont: getComputedStyle(root.querySelector('[data-slot=dashboard-metric-value]')!)
                .fontSize
            };
          });
          expect(paints.ownBar).toBe(paints.primary);
          expect(paints.modelGradient).toContain('gradient');
          expect(paints.heroGradient).not.toBe('none');
          expect(parseFloat(paints.heroFont)).toBeGreaterThanOrEqual(38);
          results.push({ id, mode, paints });
        }
        await expect(page.locator('html')).toHaveAttribute('data-theme', id);
        await expect
          .poll(() => page.locator('html').evaluate((el) => el.classList.contains('dark')))
          .toBe(mode === 'dark');
        await page.mouse.move(0, 0);
        await page.waitForTimeout(500);
        await page.screenshot({
          path: `${output}/screenshots/compare-${id}-${mode}-${key}-1440x900.png`,
          animations: 'disabled'
        });
      }
    }
  }
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  await page.context().storageState({ path: resolve('../work/geo-phase3-browser-state.json') });
  writeFileSync(
    `${output}/comparison-results.json`,
    JSON.stringify(
      {
        activityBaseline: execFileSync('git', ['rev-parse', '11b6a70'], {
          encoding: 'utf8'
        }).trim(),
        viewport: { width: 1440, height: 900 },
        sidebarExpanded: true,
        results,
        errors,
        external
      },
      null,
      2
    )
  );
});
