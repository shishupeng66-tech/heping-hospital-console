import { test, expect } from '@playwright/test';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ActivityDashboardData } from '../../src/features/activities/api/types';
import { openActivityStore } from '../../src/lib/activities/store';
import { aggregateActivities } from '../../src/features/activities/api/aggregate';
const origin = 'http://localhost:3101';
const outputs = '/Users/zhiqian/Documents/ChatGPT/医院私域服务器搭建/outputs/activity-dashboard-v1';
test('真实活动数据、单屏布局、筛选明细和只读同步权限', async ({ page, browser }) => {
  const runtime = JSON.parse(readFileSync('../work/activity-e2e-runtime.json', 'utf8'));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  expect((await page.request.get('/api/activities')).status()).toBe(401);
  const login = async (target: typeof page, username: string) => {
    const result = await target.request.post('/api/auth/sign-in/username', {
      headers: { origin },
      data: { username, password: runtime.password }
    });
    expect(result.ok()).toBeTruthy();
  };
  await login(page, 'activity-admin');
  await page.context().addCookies([{ name: 'sidebar_state', value: 'true', url: origin }]);
  await page.goto('/dashboard/activities');
  await expect(page.getByRole('heading', { name: '活动数据', exact: true })).toBeVisible();
  await expect(page.getByText('年度月度趋势', { exact: true })).toBeVisible();
  const source = (await (
    await page.request.get('/api/activities')
  ).json()) as ActivityDashboardData;
  expect(source.parsed).not.toBeNull();
  const parsed = source.parsed!;
  expect(parsed.activities.length).toBeGreaterThan(0);
  const stats = aggregateActivities(parsed, { year: parsed.year, month: null, department: null });
  expect(source.canSync).toBe(true);
  expect(JSON.stringify(source)).not.toContain('TENCENT_DOCS_TOKEN');
  if (process.env.TENCENT_DOCS_TOKEN)
    expect(JSON.stringify(source)).not.toContain(process.env.TENCENT_DOCS_TOKEN);
  await expect(page.getByRole('button', { name: '查看活动场次明细' })).toContainText(
    String(stats.count)
  );
  mkdirSync(outputs, { recursive: true });
  const layouts = [];
  for (const viewport of [
    { width: 1920, height: 1080 },
    { width: 1440, height: 900 }
  ]) {
    await page.setViewportSize(viewport);
    // Main page keeps a single chart; the department analysis drawer owns the other two.
    await expect(page.locator('[data-slot="chart"]')).toHaveCount(1);
    await page.waitForTimeout(600);
    const layout = await page.evaluate(() => {
      const scroller = document.querySelector('[data-slot="page-scroller"]')!;
      return {
        documentScroll: document.documentElement.scrollHeight,
        viewportHeight: innerHeight,
        scrollerHeight: scroller.clientHeight,
        scrollerScroll: scroller.scrollHeight,
        chartSizes: [...document.querySelectorAll('[data-slot="chart"]')].map((e) => ({
          height: e.getBoundingClientRect().height,
          width: e.getBoundingClientRect().width
        }))
      };
    });
    layouts.push({ viewport, ...layout });
    expect(layout.documentScroll).toBeLessThanOrEqual(viewport.height + 1);
    expect(layout.scrollerScroll).toBeLessThanOrEqual(layout.scrollerHeight + 1);
    expect(layout.chartSizes.every((s) => s.height > 100 && s.width > 80)).toBeTruthy();
    await page.screenshot({
      path: resolve(outputs, `activity-dashboard-${viewport.width}x${viewport.height}.png`),
      fullPage: false
    });
  }
  writeFileSync(resolve(outputs, 'layout-verification.json'), JSON.stringify(layouts, null, 2));
  await page.getByRole('button', { name: /全部 .* 科室/ }).click();
  await expect(page.getByRole('dialog').getByText('科室分析详情', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('dialog').getByText('科室预算与业绩完整对比', { exact: true })
  ).toBeVisible();
  await expect(page.getByRole('dialog').locator('[data-slot="chart"]')).toHaveCount(2);
  await expect(
    page.getByRole('dialog').getByRole('button', { name: '视光', exact: true })
  ).toBeVisible();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '查看1月活动明细', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('1月活动明细', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('combobox', { name: '月份' }).click();
  await page.getByRole('option', { name: '7月', exact: true }).click();
  await expect(page).toHaveURL(/month=7/);
  const july = aggregateActivities(parsed, { year: parsed.year, month: 7, department: null });
  await expect(page.getByRole('button', { name: '查看活动场次明细' })).toContainText(
    String(july.count)
  );
  await page.getByRole('combobox', { name: '科室' }).click();
  await page.getByRole('option', { name: '屈光', exact: true }).click();
  const filtered = aggregateActivities(parsed, { year: parsed.year, month: 7, department: '屈光' });
  await expect(page.getByRole('button', { name: '查看活动场次明细' })).toContainText(
    String(filtered.count)
  );
  await expect(page.getByText('科室未分配独立目标', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: '查看活动场次明细' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(
    page
      .getByRole('dialog')
      .getByRole('button', { name: filtered.activities[0].theme, exact: true })
  ).toBeVisible();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: filtered.activities[0].theme, exact: true })
    .click();
  await expect(
    page.getByRole('dialog').getByText(`源表第 ${filtered.activities[0].row} 行`)
  ).toBeVisible();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '重置筛选', exact: true }).click();
  await page.getByRole('button', { name: '口径与目标', exact: true }).click();
  await expect(page.getByRole('dialog').getByText('月度汇总与活动明细核对')).toBeVisible();
  await expect(page.getByRole('dialog').getByText('待确认：原值 50126')).toBeVisible();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  const trendTabs = page.getByRole('tablist', { name: '趋势指标' });
  for (const tab of ['场次', '预算', '转化', '业绩']) {
    await trendTabs.getByRole('tab', { name: tab, exact: true }).click();
    await expect(page.locator('[data-slot="chart"]')).toHaveCount(1);
  }
  // Department contribution switches metric and keeps the top six valid departments.
  const departmentTabs = page.getByRole('tablist', { name: '科室指标' });
  await departmentTabs.getByRole('tab', { name: '业绩', exact: true }).click();
  await expect(page.getByRole('button', { name: '查看屈光活动明细' })).toBeVisible();
  await departmentTabs.getByRole('tab', { name: '场次', exact: true }).click();
  await expect(page.getByRole('button', { name: '查看品牌活动明细' })).toBeVisible();
  const staffContext = await browser.newContext({ baseURL: origin });
  const staff = await staffContext.newPage();
  await login(staff, 'activity-staff');
  await staff.goto('/dashboard/activities');
  await expect(staff.getByRole('heading', { name: '活动数据', exact: true })).toBeVisible();
  await expect(staff.getByRole('button', { name: '手动同步', exact: true })).toHaveCount(0);
  expect((await staff.request.post('/api/activities/sync', { headers: { origin } })).status()).toBe(
    403
  );
  expect((await staff.request.get('/api/activities')).status()).toBe(200);
  expect(
    (
      await page.request.post('/api/activities/sync', {
        headers: { origin: 'https://invalid.example' }
      })
    ).status()
  ).toBe(403);
  // The only live remote action in this journey is a read-only sync of the pinned sheet.
  await page.getByRole('button', { name: '手动同步', exact: true }).click();
  await expect(page.getByText(/同步成功/)).toBeVisible({ timeout: 60000 });
  const after = (await (await page.request.get('/api/activities')).json()) as ActivityDashboardData;
  expect(after.parsed?.activities.length).toBeGreaterThan(0);
  expect(after.sync.lastError).toBeNull();
  const testStore = openActivityStore(runtime.activityDatabasePath);
  const failureJob = testStore.begin('cli', Date.now() + 6000);
  if (failureJob.kind !== 'started') throw new Error('test lease');
  testStore.fail(failureJob, '测试上游故障：保留上一次成功快照', Date.now() + 6000);
  testStore.db.close();
  await page.reload();
  await expect(page.getByText('同步异常 · 显示上次成功数据', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '查看活动场次明细' })).toContainText(
    String(after.parsed!.activities.length)
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: '活动数据', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  expect(errors).toEqual([]);
  await staffContext.close();
});
