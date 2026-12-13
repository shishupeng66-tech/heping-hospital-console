import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { THEMES } from '../../src/components/themes/theme.config';
import type { ReputationDataset } from '../../src/features/reputation/api/types';
import { reputationView } from '../../src/lib/reputation/aggregate';
const origin = process.env.REPUTATION_BASE_URL || 'http://localhost:3114';
const output = resolve('../work/phase4-acceptance');
const shots = `${output}/screenshots`;
async function login(page: Page, username = 'reputation-phase4-admin') {
  const { password } = JSON.parse(
    readFileSync(
      process.env.REPUTATION_RUNTIME_FILE || '../work/reputation-phase4-runtime.json',
      'utf8'
    )
  );
  expect(
    (
      await page.request.post('/api/auth/sign-in/username', {
        headers: { origin },
        data: { username, password }
      })
    ).ok()
  ).toBeTruthy();
  await page.context().addCookies([{ name: 'sidebar_state', value: 'true', url: origin }]);
  await page.addInitScript(() => {
    if (!localStorage.getItem('theme')) localStorage.setItem('theme', 'light');
  });
  mkdirSync(shots, { recursive: true });
}
async function capture(page: Page, name: string) {
  await page.locator('[data-slot=sidebar-content]').evaluateAll((els) =>
    els.forEach((el) => {
      el.scrollTop = 0;
    })
  );
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${shots}/${name}.png`, animations: 'disabled' });
}
test('真实数据、分类、日期、上下文、设置及权限', async ({ page, browser }) => {
  expect((await page.request.get('/api/reputation')).status()).toBe(401);
  await login(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/dashboard/reputation/xiaohongshu');
  const data: ReputationDataset = await (await page.request.get('/api/reputation')).json();
  expect(data.posts).toHaveLength(40);
  expect(data.comments).toHaveLength(184);
  expect(data.snapshots).toHaveLength(52);
  expect(data.assessments).toHaveLength(448);
  expect(JSON.stringify(data)).not.toMatch(/xsec_token|用户名称|TENCENT_DOCS_TOKEN/);
  await expect(page.getByRole('button', { name: '查看作品正面评价率', exact: true })).toHaveText(
    '66.7%'
  );
  await expect(page.getByRole('button', { name: '查看评论正面评价率', exact: true })).toHaveText(
    '20.0%'
  );
  await expect(page.getByRole('heading', { name: '舆情预警中心', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '评论区品牌口碑负面详情', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('1 条记录', { exact: true })).toBeVisible();
  await expect(dialog.getByText(/来源作品：/)).toBeVisible();
  await expect(dialog.getByRole('link', { name: '原始作品链接' })).toHaveAttribute(
    'href',
    /xiaohongshu.com/
  );
  await capture(page, 'detail-xhs-negative-context');
  const neg = data.assessments.find(
    (a: ReputationDataset['assessments'][number]) =>
      a.brand === 'hospital' && a.kind === 'comment' && a.sentiment === 'negative' && !a.excluded
  );
  if (!neg) throw new Error('真实小红书负面样本缺失');
  const selector = dialog.getByRole('combobox', {
    name: `处理状态-comment-${neg.id}`,
    exact: true
  });
  await selector.selectOption('已处理');
  await page.reload();
  expect(
    (await (await page.request.get('/api/reputation')).json()).assessments.find(
      (a: ReputationDataset['assessments'][number]) =>
        a.id === neg.id && a.kind === 'comment' && a.brand === 'hospital'
    ).status
  ).toBe('已处理');
  expect(
    (
      await page.request.patch('/api/reputation', {
        headers: { origin },
        data: {
          action: 'status',
          id: neg.id,
          kind: 'comment',
          brand: 'hospital',
          status: neg.status
        }
      })
    ).ok()
  ).toBeTruthy();
  await page.reload();
  await page.getByRole('combobox', { name: '筛选年份', exact: true }).selectOption('2026');
  await page.getByRole('combobox', { name: '筛选月份', exact: true }).selectOption('12');
  await page.getByRole('combobox', { name: '筛选日期', exact: true }).selectOption('13');
  await expect(page.getByRole('button', { name: '查看评论正面评价率', exact: true })).toHaveText(
    '暂无数据'
  );
  await page.getByRole('combobox', { name: '时间范围', exact: true }).selectOption('0');
  await page.getByRole('button', { name: '预警设置', exact: true }).click();
  const threshold = page.getByLabel('正面作品累计点赞阈值', { exact: false });
  await threshold.fill(String(data.rules.positiveLikes + 1));
  await page.getByRole('button', { name: '保存预警设置', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  expect((await (await page.request.get('/api/reputation')).json()).rules.positiveLikes).toBe(
    data.rules.positiveLikes + 1
  );
  await page.request.patch('/api/reputation', {
    headers: { origin },
    data: { action: 'rules', rules: data.rules }
  });
  expect(
    (
      await page.request.patch('/api/reputation', {
        headers: { origin: 'http://untrusted.invalid' },
        data: { action: 'rules', rules: data.rules }
      })
    ).status()
  ).toBe(403);
  expect(
    (
      await page.request.patch('/api/reputation', {
        headers: { origin },
        data: { action: 'rules', rules: { ...data.rules, negativeLikes: -1 } }
      })
    ).status()
  ).toBe(400);
  await page
    .getByRole('navigation', { name: '监测平台' })
    .getByRole('link', { name: '抖音', exact: true })
    .click();
  const dy = reputationView(data, 'hospital', 'douyin', 0, data.asOf);
  await expect(page.getByRole('button', { name: '查看作品正面评价率', exact: true })).toHaveText(
    `${((dy.postStats.positive / dy.postStats.total) * 100).toFixed(1)}%`
  );
  await expect(page.getByRole('button', { name: '查看评论正面评价率', exact: true })).toHaveText(
    `${((dy.commentStats.positive / dy.commentStats.total) * 100).toFixed(1)}%`
  );
  await page.getByRole('button', { name: '评论区品牌口碑正面图形', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(dialog.getByText('2 条记录', { exact: true })).toBeVisible();
  await capture(page, 'detail-douyin-positive');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '评论区品牌口碑中性详情', exact: true }).click();
  const context = dialog.getByText(/^一级评论上下文：/).first();
  await context.scrollIntoViewIfNeeded();
  await expect(context).toBeVisible();
  await capture(page, 'detail-douyin-reply-context');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '查看待核实反馈', exact: true })).toHaveCount(0);
  await page.getByText('人工核实与统计校验', { exact: true }).click();
  await page.getByRole('button', { name: '查看待核实内容', exact: true }).click();
  await expect(dialog).toBeVisible();
  await capture(page, 'detail-pending-feedback');
  await page.keyboard.press('Escape');
  const top = page
    .locator('[data-slot=card]')
    .filter({ has: page.getByRole('heading', { name: '近30天正向热门作品 TOP3', exact: true }) });
  await expect(top.getByRole('button', { name: '查看详情', exact: true })).toHaveCount(
    dy.ranked('positive', false).length
  );
  await top.getByRole('button', { name: '查看详情', exact: true }).first().click();
  await expect(dialog.getByText(/最近快照点赞/)).toBeVisible();
  await expect(dialog.getByText(/持续追踪：/)).toBeVisible();
  await page.getByRole('button', { name: '标记持续追踪', exact: true }).click();
  await expect(page.getByRole('button', { name: '取消持续追踪标记', exact: true })).toBeVisible();
  await capture(page, 'detail-douyin-post-tracking');
  await page.getByRole('button', { name: '取消持续追踪标记', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '郭海科教授', exact: true }).click();
  await expect(page.getByRole('button', { name: '查看作品正面评价率', exact: true })).toHaveText(
    '暂无数据'
  );
  await expect(page.getByRole('button', { name: '查看评论正面评价率', exact: true })).toHaveText(
    '0.0%'
  );
  await capture(page, 'douyin-professor');
  for (const [path, name] of [
    ['wechat', '微信公众号'],
    ['channels', '微信视频号']
  ]) {
    await page
      .getByRole('navigation', { name: '监测平台' })
      .getByRole('link', { name, exact: true })
      .click();
    await expect(page.getByRole('button', { name: '查看作品正面评价率', exact: true })).toHaveText(
      '暂无数据'
    );
    await expect(page.getByText('平台尚未接入，等待提供实际样本')).toHaveCount(2);
    await capture(page, `empty-${path}`);
  }
  const staff = await browser.newContext();
  const staffPage = await staff.newPage();
  await login(staffPage, 'reputation-phase4-staff');
  const staffData = await (await staffPage.request.get('/api/reputation')).json();
  expect(staffData.canManage).toBe(false);
  expect(
    (
      await staffPage.request.patch('/api/reputation', {
        headers: { origin },
        data: { action: 'rules', rules: data.rules }
      })
    ).status()
  ).toBe(403);
  await staff.close();
  expect(errors).toEqual([]);
  writeFileSync(
    `${output}/functional-results.json`,
    JSON.stringify(
      {
        raw: {
          works: data.posts.length,
          comments: data.comments.length,
          snapshots: data.snapshots.length
        },
        douyin: { posts: dy.postStats, comments: dy.commentStats },
        errors,
        accessChecks: 'anonymous401/staff403/origin403/invalid400',
        persistence: 'status/rules survive refresh, restored'
      },
      null,
      2
    )
  );
});
test('十主题明暗、刷新持久化、响应式和四页实际视觉对照', async ({ page }) => {
  await login(page);
  const errors: string[] = [],
    external: string[] = [],
    results: Record<string, unknown>[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      external.push(url.origin);
      return route.abort();
    }
    return route.continue();
  });
  await page.goto('/dashboard/reputation/xiaohongshu');
  for (const theme of THEMES) {
    await page.locator('#theme-selector').click();
    await page.getByRole('option', { name: theme.name, exact: true }).click();
    await page.waitForTimeout(600);
    for (const mode of ['light', 'dark']) {
      if (
        (await page.locator('html').evaluate((e) => e.classList.contains('dark'))) !==
        (mode === 'dark')
      )
        await page.getByRole('button', { name: '切换深色模式', exact: true }).click();
      await page.waitForTimeout(500);
      await page.reload();
      await page.waitForTimeout(600);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme.value);
      await expect
        .poll(() => page.locator('html').evaluate((e) => e.classList.contains('dark')))
        .toBe(mode === 'dark');
      const paint = await page.locator('[data-slot=reputation-dashboard]').evaluate((root) => {
        const ctx = document.createElement('canvas').getContext('2d')!;
        const rgb = (v: string) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = v;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',');
        };
        const css = getComputedStyle(root);
        const cards = root.querySelectorAll('[data-slot=card]');
        return {
          positive: rgb(
            getComputedStyle(root.querySelector('[aria-label="外部作品品牌口碑正面图形"]')!).stroke
          ),
          negative: rgb(
            getComputedStyle(root.querySelector('[aria-label="评论区品牌口碑负面图形"]')!).stroke
          ),
          primary: rgb(css.getPropertyValue('--chart-1')),
          secondary: rgb(css.getPropertyValue('--chart-2')),
          gradient: getComputedStyle(cards[0]).backgroundImage,
          text: getComputedStyle(cards[0]).color,
          background: getComputedStyle(cards[0]).backgroundColor,
          overflow: document.documentElement.scrollWidth > innerWidth + 1
        };
      });
      expect(paint.positive).toBe(paint.primary);
      expect(paint.negative).toBe(paint.secondary);
      expect(paint.gradient).not.toBe('none');
      expect(paint.overflow).toBe(false);
      expect(paint.text).not.toBe(paint.background);
      results.push({ theme: theme.value, mode, ...paint });
      await capture(page, `theme-${theme.value}-${mode}`);
      if (['vercel', 'discord', 'supabase'].includes(theme.value)) {
        for (const [key, path] of [
          ['overview', '/dashboard/overview'],
          ['activities-phase2', '/dashboard/activities'],
          ['geo', '/dashboard/brand-influence'],
          ['reputation', '/dashboard/reputation/xiaohongshu']
        ]) {
          await page.goto(path);
          if (key === 'activities-phase2')
            await expect(
              page.getByRole('heading', { name: '年度目标完成情况', exact: true })
            ).toBeVisible();
          if (key === 'geo')
            await expect(
              page.getByRole('heading', { name: '行业声量份额', exact: true })
            ).toBeVisible();
          await capture(page, `compare-${theme.value}-${mode}-${key}-1440x900`);
        }
      }
    }
  }
  for (const platform of ['xiaohongshu', 'douyin']) {
    await page.goto(`/dashboard/reputation/${platform}`);
    for (const [width, height] of [
      [1440, 900],
      [1280, 800],
      [390, 844]
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(400);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
      ).toBe(true);
      expect(
        await page
          .locator('[data-slot=reputation-dashboard]')
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
      ).toBe(true);
      await capture(page, `${platform}-${width}x${height}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const mode of ['light', 'dark']) {
      if (
        (await page.locator('html').evaluate((e) => e.classList.contains('dark'))) !==
        (mode === 'dark')
      )
        await page.getByRole('button', { name: '切换深色模式', exact: true }).click();
      await page.waitForTimeout(600);
      const height = await page
        .locator('[data-slot=reputation-dashboard]')
        .evaluate((el) => el.scrollHeight);
      await page.setViewportSize({ width: 1440, height: height + 130 });
      await capture(page, `${platform}-${mode}-complete`);
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  }
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  await page
    .context()
    .storageState({ path: resolve('../work/reputation-phase4-browser-state.json') });
  writeFileSync(
    `${output}/theme-results.json`,
    JSON.stringify(
      { results, errors, external, actualSelectors: true, refreshPersistence: true },
      null,
      2
    )
  );
});

test('简化 AI 入口、两项预警指标与人工修正入口', async ({ page }) => {
  await login(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/dashboard/reputation/douyin');
  await expect(page.getByRole('button', { name: '查看待核实反馈', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '查看正向传播提醒', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '查看负面舆情报警', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '查看作品正面评价率', exact: true })).toHaveText(
    '66.7%'
  );
  await expect(page.getByRole('button', { name: '查看评论正面评价率', exact: true })).toHaveText(
    '4.1%'
  );
  await page.getByText('人工核实与统计校验', { exact: true }).click();
  await expect(page.getByText(/尚未配置专用模型/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'AI 分析新增内容', exact: true })).toBeVisible();
  const analysis = await (
    await page.request.post('/api/reputation/analyze', {
      headers: { origin },
      data: { platform: 'douyin' }
    })
  ).json();
  expect(analysis.configured).toBe(false);
  expect(analysis.reason).toMatch(/口碑模型分析/);
  await page.getByRole('button', { name: '评论区品牌口碑正面详情', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const brand = dialog.getByRole('combobox', { name: /^品牌归属-/ }).first();
  await expect(brand).toBeVisible();
  const sentiment = dialog.getByRole('combobox', { name: /^情感分类-/ }).first();
  const original = await sentiment.inputValue();
  await sentiment.selectOption(original === 'neutral' ? 'negative' : 'neutral');
  await page.waitForTimeout(400);
  await dialog
    .getByRole('combobox', { name: /^情感分类-/ })
    .first()
    .selectOption(original);
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await capture(page, 'ai-simplified-douyin');
  expect(errors).toEqual([]);
});
