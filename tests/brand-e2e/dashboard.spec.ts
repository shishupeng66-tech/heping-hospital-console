import { test, expect, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const origin = 'http://localhost:3103';
const output = '/Users/zhiqian/Documents/ChatGPT/医院私域服务器搭建/outputs/brand-influence-v1';
test('真实六平台品牌指标、四维检测、筛选、详情与原功能保留', async ({ page, browser }) => {
  mkdirSync(output, { recursive: true });
  const runtime = JSON.parse(readFileSync('../work/brand-e2e-runtime.json', 'utf8'));
  expect((await page.request.get('/api/brand-influence')).status()).toBe(401);
  const login = async (p: Page, username: string) =>
    expect(
      (
        await p.request.post('/api/auth/sign-in/username', {
          headers: { origin },
          data: { username, password: runtime.password }
        })
      ).ok()
    ).toBeTruthy();
  await login(page, 'brand-admin');
  await page.context().addCookies([{ name: 'sidebar_state', value: 'true', url: origin }]);
  const errors: string[] = [],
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
  await page.goto('/dashboard/brand-influence');
  await expect(page.getByRole('heading', { name: '品牌影响力', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '模型管理', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '活动数据', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '查看AI 品牌提及率样本', exact: true })).toHaveText(
    '66.7%'
  );
  await expect(page.getByRole('button', { name: '查看单独推荐率样本', exact: true })).toHaveText(
    '33.3%'
  );
  await expect(page.getByRole('button', { name: '查看正面评价率样本', exact: true })).toHaveText(
    '50.0%'
  );
  const payload = await (await page.request.get('/api/brand-influence')).json();
  expect(payload.samples).toHaveLength(6);
  expect(JSON.stringify(payload)).not.toContain('raw_result');
  expect(
    payload.samples.reduce((n: number, s: { sources: unknown[] }) => n + s.sources.length, 0)
  ).toBe(169);
  expect((await page.request.post('/api/brand-influence', { headers: { origin } })).status()).toBe(
    405
  );
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  expect(await overflow()).toBe(false);
  const capture = async (name: string) => {
    const height = await page
      .locator('h1')
      .evaluate((el) => el.closest('[data-slot=brand-dashboard]')!.scrollHeight);
    await page.setViewportSize({ width: 1440, height: Math.min(10000, height + 110) });
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
  };
  const compact = await page
    .locator('h1')
    .evaluate((el) => el.closest('[data-slot=brand-dashboard]')!.scrollHeight);
  expect(compact, '默认页面应紧凑，不让次级分析占满页面').toBeLessThan(1600);
  for (const title of ['各 AI 平台表现', '自身品牌评价', '自身品牌印象']) {
    const box = await page
      .locator('[data-slot=card]')
      .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
      .boundingBox();
    expect(box!.height, title).toBeLessThan(240);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `${output}/品牌影响力-紧凑布局.png` });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await capture('医院模式-完整页面');
  await page.locator('#brand-detection > summary').click();
  await page.getByRole('button', { name: '腾讯元宝 · 查看跨问题辅助命中' }).click();
  await page.getByRole('tab', { name: '品牌分析', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('未提及', { exact: true }).first()).toBeVisible();
  await expect(
    page.getByRole('dialog').getByText('思考及执行过程命中证据（不计入核心指标）', { exact: true })
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#brand-detection > summary').click();
  await page.getByRole('button', { name: '查看豆包监测详情' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect((await page.getByRole('dialog').boundingBox())!.width).toBeGreaterThan(750);
  await expect(
    page.getByRole('dialog').locator('mark').filter({ hasText: '和平眼科' }).first()
  ).toBeVisible();
  await page.getByRole('tab', { name: '品牌分析', exact: true }).click();
  await expect(
    page.getByRole('dialog').getByText('规则检测 + 人工证据标注', { exact: true })
  ).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${output}/监测详情-品牌分析.png` });
  await page.getByRole('tab', { name: '搜索过程', exact: true }).click();
  await expect(page.getByRole('dialog').getByText(/上海知名私立眼科医院 爱尔眼科/)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: '郭海科教授', exact: true }).click();
  await expect(page.getByRole('button', { name: '查看AI 品牌提及率样本', exact: true })).toHaveText(
    '0.0%'
  );
  await expect(page.getByRole('button', { name: '查看正面评价率样本', exact: true })).toHaveText(
    '暂无样本'
  );
  await page.getByRole('button', { name: '完整排行榜', exact: false }).click();
  await expect(page.getByRole('cell', { name: '郭海科教授 自身品牌' })).toBeVisible();
  await page.locator('#brand-competition > summary').click();
  await capture('教授模式-完整页面');
  await page.getByRole('button', { name: '查看小红书点点监测详情' }).click();
  await expect(page.getByRole('button', { name: '原始对话链接不可用' })).toBeDisabled();
  await expect(page.getByRole('dialog')).not.toContainText('dqa:quote');
  await page.getByRole('tab', { name: '回答原文', exact: true }).click();
  await page.screenshot({ path: `${output}/监测详情-点点原文.png` });
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: '时间范围' }).click();
  await page.getByRole('option', { name: '自定义时间', exact: true }).click();
  await page.getByLabel('开始日期', { exact: true }).fill('2026-12-01');
  await page.getByLabel('结束日期', { exact: true }).fill('2026-12-11');
  await expect(page.getByRole('button', { name: '查看AI 品牌提及率样本', exact: true })).toHaveText(
    '暂无样本'
  );
  await page.getByLabel('结束日期', { exact: true }).fill('2026-12-12');
  await page.getByLabel('开始日期', { exact: true }).fill('2026-12-12');
  await page.getByRole('combobox', { name: 'AI平台', exact: true }).click();
  await page.getByRole('option', { name: 'ChatGPT', exact: true }).click();
  await expect(page.getByText('有效回答 1 份', { exact: false })).toBeVisible();
  await page.getByRole('combobox', { name: 'AI平台', exact: true }).click();
  await page.getByRole('option', { name: '全部 AI 平台', exact: true }).click();
  await page.getByRole('tab', { name: '和平眼科医院', exact: true }).click();
  await page.getByRole('button', { name: '完整排行榜', exact: false }).click();
  await page.getByRole('heading', { name: '完整同行排行榜', exact: true }).scrollIntoViewIfNeeded();
  await page
    .locator('[data-slot=card]')
    .filter({ has: page.getByRole('heading', { name: '完整同行排行榜', exact: true }) })
    .screenshot({ path: `${output}/同行排行榜.png` });
  await page.getByRole('button', { name: '查看和平眼科医院同行详情' }).click();
  await expect(
    page.getByRole('dialog').getByText('豆包 · 2026-12-12', { exact: true })
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  expect(await overflow()).toBe(false);
  await page.getByRole('heading', { name: '品牌影响力', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${output}/移动端.png` });
  await page.setViewportSize({ width: 1440, height: 1000 });
  const staff = await browser.newContext({ baseURL: origin });
  const staffPage = await staff.newPage();
  await login(staffPage, 'brand-staff');
  await staffPage.goto('/dashboard/brand-influence');
  await expect(staffPage.getByRole('heading', { name: '品牌影响力', exact: true })).toBeVisible();
  expect((await staffPage.request.get('/api/models')).status()).toBe(403);
  await staff.close();
  await page.goto('/dashboard/activities');
  await expect(page.getByRole('heading', { name: '活动数据', exact: true })).toBeVisible();
  const activity = await (await page.request.get('/api/activities')).json();
  expect(activity.parsed.activities.length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  writeFileSync(
    `${output}/浏览器验证.json`,
    JSON.stringify(
      {
        errors,
        externalRequests: external,
        samples: 6,
        rawSourceRecords: 169,
        originalActivities: activity.parsed.activities.length
      },
      null,
      2
    )
  );
});
