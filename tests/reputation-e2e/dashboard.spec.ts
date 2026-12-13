import { test, expect, type Page } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
const origin = 'http://localhost:3104';
const output = '/Users/zhiqian/Documents/ChatGPT/医院私域服务器搭建/outputs/brand-reputation-v1';
test('真实Excel口碑、四路由、分类详情、管理权限、持久设置及原有仪表盘', async ({
  page,
  browser
}) => {
  mkdirSync(output, { recursive: true });
  const { password } = JSON.parse(readFileSync('../work/reputation-e2e-runtime.json', 'utf8'));
  expect((await page.request.get('/api/reputation')).status()).toBe(401);
  const login = async (p: Page, username: string) =>
    expect(
      (
        await p.request.post('/api/auth/sign-in/username', {
          headers: { origin },
          data: { username, password }
        })
      ).ok()
    ).toBeTruthy();
  await login(page, 'brand-admin');
  await page.context().addCookies([{ name: 'sidebar_state', value: 'true', url: origin }]);
  await page.addInitScript(() => {
    if (!localStorage.getItem('theme')) localStorage.setItem('theme', 'dark');
  });
  const errors: string[] = [],
    external: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (!['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) {
      external.push(u.origin);
      return route.abort();
    }
    return route.continue();
  });
  await page.goto('/dashboard/reputation/xiaohongshu');
  await expect(page.getByRole('navigation', { name: '监测平台' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '品牌口碑与舆情', exact: true })).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: '品牌口碑与舆情', exact: true }).first()
  ).toBeVisible();
  const payload = await (await page.request.get('/api/reputation')).json();
  expect(
    (
      await page.request.patch('/api/reputation', {
        headers: { origin },
        data: { action: 'rules', rules: { ...payload.rules, negativeLikes: -1 } }
      })
    ).status()
  ).toBe(400);

  expect(payload.posts).toHaveLength(20);
  expect(payload.comments).toHaveLength(42);
  expect(payload.snapshots).toHaveLength(25);
  expect(JSON.stringify(payload)).not.toContain('xsec_token');
  expect(JSON.stringify(payload)).not.toContain('用户名称');
  await expect(page.getByRole('button', { name: '查看有效外部作品数', exact: true })).toHaveText(
    '3'
  );
  await expect(page.getByRole('button', { name: '查看作品正面评价率', exact: true })).toHaveText(
    '66.7%'
  );
  await expect(page.getByRole('button', { name: '查看评论正面评价率', exact: true })).toHaveText(
    '20.0%'
  );
  await expect(page.getByRole('button', { name: '查看待核实品牌反馈数', exact: true })).toHaveText(
    '1'
  );
  await page.getByRole('combobox', { name: '筛选年份', exact: true }).selectOption('2026');
  await expect(page.getByRole('button', { name: '查看有效外部作品数', exact: true })).toHaveText(
    '1'
  );
  await page.getByRole('combobox', { name: '筛选月份', exact: true }).selectOption('2');
  await expect(
    page.getByRole('combobox', { name: '筛选日期', exact: true }).getByRole('option')
  ).toHaveCount(29);
  await page.getByRole('combobox', { name: '筛选月份', exact: true }).selectOption('12');
  await page.getByRole('combobox', { name: '筛选日期', exact: true }).selectOption('12');
  await expect(page.getByRole('button', { name: '查看评论正面评价率', exact: true })).toHaveText(
    '0.0%'
  );
  await expect(page.getByRole('button', { name: '查看待核实品牌反馈数', exact: true })).toHaveText(
    '1'
  );
  await page.getByRole('combobox', { name: '筛选日期', exact: true }).selectOption('13');
  await expect(page.getByRole('button', { name: '查看评论正面评价率', exact: true })).toHaveText(
    '—'
  );
  await page.getByRole('combobox', { name: '时间范围', exact: true }).selectOption('0');
  await expect(page.getByRole('combobox', { name: '筛选年份', exact: true })).toHaveValue('0');
  await expect(page.getByRole('button', { name: '查看有效外部作品数', exact: true })).toHaveText(
    '3'
  );
  const root = page.locator('[data-slot=reputation-dashboard]');
  const contentBox = await root.boundingBox();
  const metricsBox = await page
    .getByRole('button', { name: '查看有效外部作品数', exact: true })
    .locator('..')
    .locator('..')
    .boundingBox();
  expect(metricsBox!.width).toBeGreaterThan(contentBox!.width - 60);

  const capture = async (name: string) => {
    const height = await root.evaluate((el) => el.scrollHeight);
    await page.setViewportSize({ width: 1440, height: Math.min(height + 110, 10000) });
    await page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
  };
  await capture('小红书-医院完整页面');
  await page.getByRole('button', { name: '评论区品牌口碑正面详情', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('4 条记录', { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1');
  await page.screenshot({ path: `${output}/正面评论详情.png` });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '评论区品牌口碑负面详情', exact: true }).click();
  await expect(
    page
      .getByRole('dialog')
      .getByText('开刀靠谱，但开完刀，我妈每周被忽悠去做常规检查和治疗，过度治疗，打擦边球那种', {
        exact: true
      })
      .first()
  ).toBeVisible();
  await expect(
    page.getByRole('dialog').getByText('和平眼科医院', { exact: false }).first()
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1');
  await page.screenshot({ path: `${output}/负面评论详情.png` });
  const negative = payload.assessments.find(
    (a: { brand: string; kind: string; sentiment: string; excluded: boolean }) =>
      a.brand === 'hospital' && a.kind === 'comment' && a.sentiment === 'negative' && !a.excluded
  );
  const statusSelector = page
    .getByRole('dialog')
    .getByRole('combobox', { name: `处理状态-comment-${negative.id}`, exact: true });
  await statusSelector.selectOption('已处理');
  await expect
    .poll(
      async () =>
        (await (await page.request.get('/api/reputation')).json()).assessments.find(
          (a: { brand: string; id: string; kind: string }) =>
            a.brand === 'hospital' && a.kind === 'comment' && a.id === negative.id
        ).status
    )
    .toBe('已处理');
  await statusSelector.selectOption('待核实');

  await page.getByRole('button', { name: '查看来源作品', exact: true }).click();
  await expect(
    page.getByRole('dialog').getByRole('link', { name: '打开原始作品' })
  ).toHaveAttribute('href', /xiaohongshu.com\/explore\//);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '查看历史样本预览', exact: true }).click();
  const positiveCard = page
    .locator('[data-slot=card]')
    .filter({ has: page.getByRole('heading', { name: '正向热门作品 TOP3', exact: true }) });
  await expect(positiveCard.getByText('散光ICL晶体植入实测', { exact: true })).toBeVisible();
  await positiveCard.getByRole('button', { name: '查看详情', exact: true }).first().click();
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1');
  await page.screenshot({ path: `${output}/重点作品详情.png` });
  await page.getByRole('button', { name: '标记持续追踪', exact: true }).click();
  await expect(page.getByRole('button', { name: '取消持续追踪标记', exact: true })).toBeVisible();
  const tracked = await (await page.request.get('/api/reputation')).json();
  expect(tracked.tracking.some((t: { continuous: boolean }) => t.continuous)).toBe(true);

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '预警设置', exact: true }).click();
  await page.getByLabel('正面作品累计点赞阈值', { exact: false }).fill('10');
  await page.getByRole('button', { name: '保存预警设置', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('正向传播提醒', { exact: true })).toBeVisible();
  expect((await (await page.request.get('/api/reputation')).json()).rules.positiveLikes).toBe(10);
  await page.getByRole('button', { name: '预警设置', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCSS('opacity', '1');
  await page.screenshot({ path: `${output}/预警设置.png` });
  await page.keyboard.press('Escape');
  expect(
    (
      await page.request.patch('/api/reputation', {
        headers: { origin: 'https://invalid.example' },
        data: { action: 'rules', rules: payload.rules }
      })
    ).status()
  ).toBe(403);
  await page.getByRole('button', { name: '郭海科教授', exact: true }).click();
  await expect(page.getByRole('button', { name: '查看有效外部作品数', exact: true })).toHaveText(
    '—'
  );
  await expect(page.getByRole('button', { name: '查看评论正面评价率', exact: true })).toHaveText(
    '100.0%'
  );
  await capture('小红书-郭海科模式');
  await page.getByRole('combobox', { name: '时间范围', exact: true }).selectOption('7');
  await expect(page.getByRole('button', { name: '查看评论正面评价率', exact: true })).toHaveText(
    '—'
  );
  for (const [route, label] of [
    ['douyin', '抖音'],
    ['wechat', '微信公众号'],
    ['channels', '微信视频号']
  ]) {
    await page.getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(route + '$'));
    await expect(page.getByRole('button', { name: '查看有效外部作品数', exact: true })).toHaveText(
      '—'
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(
      false
    );
    if (route === 'douyin') await capture('抖音-空状态');
  }
  await expect(page.getByRole('button', { name: '品牌口碑与舆情', exact: true })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: '监测平台' }).getByRole('link')).toHaveCount(4);
  await page.goto('/dashboard/activities');
  await expect(page.getByRole('button', { name: '查看活动场次明细', exact: true })).toContainText(
    '114'
  );
  await page.goto('/dashboard/brand-influence');
  await expect(page.getByRole('button', { name: '查看AI 品牌提及率样本', exact: true })).toHaveText(
    '66.7%'
  );
  await page.goto('/dashboard/reputation/xiaohongshu');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(
    false
  );
  await page.screenshot({ path: `${output}/移动端.png` });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const staff = await browser.newPage();
  await login(staff, 'brand-staff');
  const rd = await (await staff.request.get('/api/reputation')).json();
  expect(rd.canManage).toBe(false);
  expect(
    (
      await staff.request.patch('/api/reputation', {
        headers: { origin },
        data: { action: 'rules', rules: payload.rules }
      })
    ).status()
  ).toBe(403);
  await staff.close();
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  writeFileSync(
    `${output}/浏览器验证.json`,
    JSON.stringify(
      {
        passed: true,
        errors,
        external,
        samples: {
          posts: payload.posts.length,
          comments: payload.comments.length,
          snapshots: payload.snapshots.length
        }
      },
      null,
      2
    ),
    { mode: 0o600 }
  );
});
