import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { THEMES } from '../../src/components/themes/theme.config';
const origin = 'http://localhost:3113';
const output = resolve('../work/phase3-geo-v2');
const card = (page: Page, title: string) =>
  page
    .locator('[data-slot=card]')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const metric = (page: Page, index: number) =>
  page.locator('[data-slot=dashboard-metric-value]').nth(index);

test('真实数据、Bento布局、筛选及所有详情入口', async ({ page, browser }) => {
  mkdirSync(`${output}/screenshots`, { recursive: true });
  const runtime = JSON.parse(readFileSync('../work/geo-phase3-runtime.json', 'utf8'));
  expect((await page.request.get('/api/brand-influence')).status()).toBe(401);
  const login = async (p: Page, username: string) =>
    expect(
      (
        await p.request.post(`${origin}/api/auth/sign-in/username`, {
          headers: { origin },
          data: { username, password: runtime.password }
        })
      ).ok()
    ).toBeTruthy();
  await login(page, 'geo-phase3-admin');
  await page.context().addCookies([
    { name: 'sidebar_state', value: 'true', url: origin },
    { name: 'active_theme', value: 'discord', url: origin }
  ]);
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  const errors: string[] = [],
    external: string[] = [],
    writes: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      external.push(url.origin);
      return route.abort();
    }
    if (request.method() !== 'GET' && !url.pathname.startsWith('/api/auth/'))
      writes.push(`${request.method()} ${url.pathname}`);
    return route.continue();
  });
  await page.goto('/dashboard/brand-influence');
  await expect(page.getByRole('heading', { name: '品牌影响力', exact: true })).toBeVisible();
  const payload = await (await page.request.get('/api/brand-influence')).json();
  expect(payload.samples).toHaveLength(6);
  expect(JSON.stringify(payload)).not.toContain('raw_result');
  expect(
    payload.samples.reduce((n: number, s: { sources: unknown[] }) => n + s.sources.length, 0)
  ).toBe(169);
  await expect(metric(page, 0)).toHaveText('66.7%');
  await expect(metric(page, 1)).toHaveText('33.3%');
  await expect(metric(page, 2)).toHaveText('50.0%');
  await expect(card(page, '品牌认知标签').getByRole('button', { name: /白内障/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: '行业声量份额', exact: true })).toHaveCount(0);
  const capture = async (name: string) => {
    await page.mouse.move(0, 0);
    await page.screenshot({ path: `${output}/screenshots/${name}.png`, animations: 'disabled' });
  };
  const close = async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  const layouts = [];
  for (const size of [
    { width: 1440, height: 900 },
    { width: 1280, height: 800 },
    { width: 1440, height: 1000 }
  ]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(200);
    const result = await page.locator('[data-slot=brand-dashboard]').evaluate((root) => ({
      viewport: { width: innerWidth, height: innerHeight },
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      scroller: (() => {
        const s = document.querySelector('[data-slot=page-scroller]')!;
        return { content: s.scrollHeight, available: s.clientHeight };
      })(),
      cards: [...root.querySelectorAll('[data-slot=card]')].map((el) => {
        const r = el.getBoundingClientRect();
        return {
          name: el.querySelector('h2')?.textContent || el.textContent?.slice(0, 30),
          x: r.x,
          y: r.y,
          width: r.width,
          height: r.height
        };
      })
    }));
    expect(result.overflow).toBe(false);
    layouts.push(result);
    expect(result.cards[0].height).toBeGreaterThanOrEqual(350);
    expect(result.cards[1].height).toBeGreaterThanOrEqual(168);
    expect(Math.abs(result.cards[1].y - result.cards[2].y)).toBeLessThan(2);
    expect(result.cards[3].y).toBeGreaterThan(result.cards[1].y);
    expect(Math.abs(result.cards[4].y - result.cards[5].y)).toBeLessThan(2);
    expect(Math.abs(result.cards[4].width - result.cards[5].width)).toBeLessThan(2);
    await capture(`discord-light-${size.width}x${size.height}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (let i = 0; i < 3; i++) {
    await metric(page, i).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect((await page.getByRole('dialog').boundingBox())!.width).toBeGreaterThanOrEqual(849);
    await close();
  }
  await page.getByRole('button', { name: '指标解释：AI 品牌提及率', exact: true }).hover();
  await expect(page.locator('[data-slot=tooltip-content]')).toContainText('最终回答有效正文');
  await card(page, '自身品牌可见度趋势').locator('.recharts-area-dots circle').first().hover();
  await expect(card(page, '自身品牌可见度趋势').locator('.recharts-tooltip-wrapper')).toBeVisible();
  await card(page, '自身品牌可见度趋势')
    .getByRole('button', { name: '历史详情 ›', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: '最新品牌监测记录', exact: true })).toBeVisible();
  await close();
  await card(page, '同行 AI 提及率对比')
    .getByRole('button', { name: '完整排行榜 ›', exact: true })
    .click();
  await capture('voice-share-detail');
  await capture('complete-peer-ranking');
  await page.getByRole('button', { name: '查看和平眼科医院同行详情', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button')
    .filter({ hasText: '豆包 · 2026-12-12' })
    .click();
  await expect(
    page.getByRole('dialog').locator('mark').filter({ hasText: '和平眼科' }).first()
  ).toBeVisible();
  await capture('original-answer');
  await page.getByRole('tab', { name: '品牌分析', exact: true }).click();
  await expect(page.getByText('规则检测 + 人工证据标注', { exact: true })).toBeVisible();
  await capture('brand-evaluation-evidence');
  await page.getByRole('tab', { name: '搜索过程', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('上海知名私立眼科医院 爱尔眼科');
  await close();
  for (const name of ['正面', '中性', '负面']) {
    await page
      .locator('[aria-label=自身品牌评价]')
      .getByRole('button', { name: new RegExp(`^${name} \\d`) })
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    if (name === '正面') await capture('positive-evaluation-detail');
    if (name === '负面')
      await expect(page.getByRole('dialog')).toContainText('当前范围没有对应样本');
    await close();
  }
  await card(page, '标签证据').getByRole('button', { name: '全部 ›', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('未经核实');
  await capture('brand-impressions-detail');
  await close();
  await card(page, '网络信源').getByRole('button', { name: '详情 ›', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('明确引用');
  await page.getByRole('button', { name: '查看全部信源', exact: true }).click();
  await expect(page.getByRole('dialog').locator('article')).toHaveCount(104);
  await capture('network-sources-detail');
  await close();
  await card(page, '监测记录').getByRole('button', { name: '全部 ›', exact: true }).click();
  await page.getByLabel('筛选监测问题').fill('不存在的问题');
  await expect(page.getByRole('dialog')).toContainText('暂无匹配的监测记录');
  await page.getByLabel('筛选监测问题').fill('');
  await page.getByRole('button', { name: '查看豆包监测详情', exact: true }).click();
  await expect(page.getByRole('tab', { name: '网络信源', exact: true })).toBeVisible();
  await close();
  await page.getByRole('button', { name: '检测口径', exact: true }).click();
  await page.getByRole('button', { name: '腾讯元宝 · 查看跨问题辅助命中' }).click();
  await page.getByRole('tab', { name: '品牌分析', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('思考及执行过程命中证据（不计入核心指标）');
  await close();
  await page.getByRole('tab', { name: '郭海科教授', exact: true }).click();
  await expect(metric(page, 0)).toHaveText('0.0%');
  await expect(metric(page, 2)).toHaveText('暂无样本');
  await capture('professor-mode');
  await card(page, '各 AI 模型表现')
    .getByRole('button', { name: '小红书点点', exact: false })
    .click();
  await page.getByRole('dialog').getByRole('button').filter({ hasText: '小红书点点' }).click();
  await expect(page.getByRole('button', { name: '原始对话链接不可用' })).toBeDisabled();
  await close();
  await page.getByRole('combobox', { name: '时间范围' }).click();
  await page.getByRole('option', { name: '自定义时间', exact: true }).click();
  await page.getByLabel('开始日期', { exact: true }).fill('2026-12-01');
  await page.getByLabel('结束日期', { exact: true }).fill('2026-12-11');
  await expect(metric(page, 0)).toHaveText('暂无样本');
  await page.getByLabel('结束日期', { exact: true }).fill('2026-12-12');
  await page.getByLabel('开始日期', { exact: true }).fill('2026-12-12');
  await page.getByRole('combobox', { name: 'AI平台', exact: true }).click();
  await page.getByRole('option', { name: 'ChatGPT', exact: true }).click();
  await expect(page.getByText(/有效回答 1 份/)).toBeVisible();
  await card(page, '监测记录').getByRole('button', { name: '全部 ›', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('row')).toHaveCount(2);
  await close();
  await page.getByLabel('开始日期', { exact: true }).fill('2026-12-13');
  await expect(page.getByRole('alert').filter({ hasText: '请选择有效的起止日期' })).toBeVisible();
  await page.getByLabel('开始日期', { exact: true }).fill('2026-12-12');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(
    false
  );
  await capture('mobile-390x844');
  const staff = await browser.newContext({ baseURL: origin });
  const staffPage = await staff.newPage();
  await login(staffPage, 'geo-phase3-staff');
  await staffPage.goto('/dashboard/brand-influence');
  await expect(staffPage.getByRole('heading', { name: '品牌影响力', exact: true })).toBeVisible();
  expect((await staffPage.request.get('/api/models')).status()).toBe(403);
  await staff.close();
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  expect(writes).toEqual([]);
  writeFileSync(
    `${output}/interaction-results.json`,
    JSON.stringify({ errors, external, writes, layouts, sampleCount: 6, sourceCount: 169 }, null, 2)
  );
});

test('10套主题深浅模式、图形跟随与截图', async ({ page }) => {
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
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.goto('/dashboard/brand-influence');
  mkdirSync(`${output}/screenshots`, { recursive: true });
  const results = [],
    errors: string[] = [],
    external: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      external.push(url.origin);
      return route.abort();
    }
    return route.continue();
  });
  for (const theme of THEMES) {
    await page.locator('#theme-selector').click();
    await page.getByRole('option', { name: theme.name, exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme.value);
    for (const mode of ['light', 'dark'] as const) {
      if (
        (await page.locator('html').evaluate((el) => el.classList.contains('dark'))) !==
        (mode === 'dark')
      )
        await page.getByRole('button', { name: '切换深色模式', exact: true }).click();
      await expect
        .poll(() => page.locator('html').evaluate((el) => el.classList.contains('dark')))
        .toBe(mode === 'dark');
      await page.mouse.move(0, 0);
      await page.waitForTimeout(500); // Wait for the existing theme reveal before measuring/capturing.
      const state = await page.locator('[data-slot=brand-dashboard]').evaluate((root) => ({
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        localTheme: root.hasAttribute('data-theme') || root.classList.contains('dark'),
        background: getComputedStyle(root.querySelectorAll('[data-slot=card]')[0]).backgroundColor,
        graph: getComputedStyle(root.querySelector('.recharts-area-dots circle')!).fill,
        positive: getComputedStyle(root).getPropertyValue('--sentiment-positive'),
        value: root.querySelector('[data-slot=dashboard-metric-value]')!.textContent
      }));
      expect(state.overflow).toBe(false);
      expect(state.localTheme).toBe(false);
      expect(state.value).toBe('66.7%');
      expect(state.graph).not.toBe('none');
      results.push({ theme: theme.value, mode, ...state });
      if (['discord', 'supabase', 'vercel'].includes(theme.value)) {
        await page.screenshot({
          path: `${output}/screenshots/${theme.value}-${mode}-1440x900.png`,
          animations: 'disabled'
        });
        const extra = await page
          .locator('[data-slot=page-scroller]')
          .evaluate((el) => el.scrollHeight - el.clientHeight);
        await page.setViewportSize({ width: 1440, height: 904 + extra });
        await page.waitForTimeout(200);
        await page.screenshot({
          path: `${output}/screenshots/${theme.value}-${mode}-full.png`,
          animations: 'disabled'
        });
        await page.setViewportSize({ width: 1440, height: 900 });
      }
    }
  }
  expect(new Set(results.map((r) => r.graph)).size).toBeGreaterThan(5);
  expect(
    new Set(results.filter((r) => r.mode === 'light').map((r) => r.positive)).size
  ).toBeGreaterThan(5);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  writeFileSync(
    `${output}/theme-results.json`,
    JSON.stringify({ results, errors, external }, null, 2)
  );
});
