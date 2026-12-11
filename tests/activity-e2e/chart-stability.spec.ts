import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
const origin = 'http://localhost:3101';
test('科室对比图在常显滚动条、缩放和小数尺寸下保持稳定', async ({ browser }) => {
  const runtime = JSON.parse(readFileSync('../work/activity-e2e-runtime.json', 'utf8'));
  const context = await browser.newContext({ baseURL: origin, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.request.post('/api/auth/sign-in/username', {
    headers: { origin },
    data: { username: 'activity-admin', password: runtime.password }
  });
  await context.addCookies([{ name: 'sidebar_state', value: 'true', url: origin }]);
  await page.goto('/dashboard/activities');
  await expect(page.getByRole('heading', { name: '科室预算与业绩', exact: true })).toBeVisible();
  // Exercise space-consuming scrollbar preferences as well as fractional chart sizes.
  await page.addStyleTag({
    content:
      '* { scrollbar-width: auto !important; } [data-slot=card] div { scrollbar-gutter: stable; } ::-webkit-scrollbar { width: 12px; height: 12px; } ::-webkit-scrollbar-thumb { background: var(--border); border-radius: 6px; }'
  });
  const results = [];
  for (const variant of [
    { width: 1440, height: 900, zoom: 1 },
    { width: 1441, height: 901, zoom: 1 },
    { width: 1517, height: 913, zoom: 1.1 },
    { width: 1763, height: 987, zoom: 1.25 },
    { width: 1920, height: 1080, zoom: 1 },
    { width: 1179, height: 845, zoom: 1 }
  ]) {
    await page.setViewportSize({ width: variant.width, height: variant.height });
    await page.evaluate((z) => {
      document.body.style.zoom = String(z);
    }, variant.zoom);
    await page.mouse.move(10, 10);
    await page.waitForTimeout(700);
    const samples = await page.evaluate(async () => {
      const panel = [...document.querySelectorAll('[data-slot="card"]')].find(
        (e) => e.querySelector('h2')?.textContent === '科室预算与业绩'
      )!;
      const chart = panel.querySelector('[data-slot="chart"]')!;
      const frames: number[][] = [];
      const end = performance.now() + 1800;
      while (performance.now() < end) {
        const r = chart.getBoundingClientRect();
        const s = chart.querySelector('svg.recharts-surface')?.getBoundingClientRect();
        frames.push([r.width, r.height, s?.width ?? 0, s?.height ?? 0]);
        await new Promise(requestAnimationFrame);
      }
      let scrollbarSpace = 0;
      for (let node = chart as HTMLElement; node !== panel; node = node.parentElement!) {
        const style = getComputedStyle(node);
        scrollbarSpace += Math.max(
          0,
          node.offsetWidth -
            node.clientWidth -
            parseFloat(style.borderLeftWidth) -
            parseFloat(style.borderRightWidth)
        );
        scrollbarSpace += Math.max(
          0,
          node.offsetHeight -
            node.clientHeight -
            parseFloat(style.borderTopWidth) -
            parseFloat(style.borderBottomWidth)
        );
      }
      return {
        frames,
        scrollbarSpace,
        documentOverflow: document.documentElement.scrollHeight > innerHeight + 1
      };
    });
    const unique = new Set(samples.frames.map((f) => f.join(','))).size;
    results.push({
      ...variant,
      unique,
      scrollbarSpace: samples.scrollbarSpace,
      first: samples.frames[0],
      last: samples.frames.at(-1)
    });
    expect(samples.scrollbarSpace, '自适应图表不应产生额外滚动条').toBeLessThanOrEqual(1);
    if (variant.zoom === 1) expect(samples.documentOverflow).toBe(false);
  }
  mkdirSync('../work', { recursive: true });
  writeFileSync('../work/chart-stability-after.json', JSON.stringify(results, null, 2));
  for (const result of results) expect(result.unique, JSON.stringify(result)).toBe(1);
  // Full vertical labels must stay inside the card, including the longest name.
  const labels = page.locator('[data-department-name]');
  await expect(labels).toHaveCount(22);
  const labelLayout = await labels.evaluateAll((nodes) =>
    nodes.map((node) => {
      const text = node.querySelector('text')!;
      const card = node.closest('[data-slot=card]')!.getBoundingClientRect();
      const bounds = text.getBoundingClientRect();
      const spans = [...text.querySelectorAll('tspan')];
      return {
        complete:
          text.textContent === node.getAttribute('data-department-name')!.replace(/\s/g, ''),
        vertical: spans.every((span) => span.getAttribute('x') === '0'),
        fits:
          bounds.bottom <= card.bottom && bounds.left >= card.left && bounds.right <= card.right,
        fill: getComputedStyle(text).fill
      };
    })
  );
  expect(labelLayout.every((label) => label.complete && label.vertical && label.fits)).toBe(true);
  // Hover and a local 20-second polling refresh must not restart a size loop.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => {
    document.body.style.zoom = '1';
  });
  const card = page
    .locator('[data-slot=card]')
    .filter({ has: page.getByRole('heading', { name: '科室预算与业绩', exact: true }) });
  const initial = await card.evaluate((node) => ({
    width: (node as HTMLElement).offsetWidth,
    height: (node as HTMLElement).offsetHeight,
    transform: getComputedStyle(node).transform
  }));
  const chart = page.locator('[data-slot=chart]').nth(2);
  await chart.hover();
  await page.waitForTimeout(500);
  const hovered = await card.evaluate((node) => ({
    width: (node as HTMLElement).offsetWidth,
    height: (node as HTMLElement).offsetHeight,
    transform: getComputedStyle(node).transform
  }));
  expect(hovered.width).toBe(initial.width);
  expect(hovered.height).toBe(initial.height);
  expect(hovered.transform).not.toBe('none');
  const before = await chart.boundingBox();
  await page.waitForResponse((r) => new URL(r.url()).pathname === '/api/activities' && r.ok(), {
    timeout: 25000
  });
  await page.waitForTimeout(500);
  const after = await chart.boundingBox();
  expect(after).toEqual(before);
  await page.screenshot({ path: '../work/activity-dashboard-hover.png' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => card.evaluate((node) => getComputedStyle(node).transform)).toBe('none');
  await context.close();
});
