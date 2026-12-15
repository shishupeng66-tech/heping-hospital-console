// Read-only business verification against a running isolated preview; no screenshots.
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import Database from 'better-sqlite3';
import { buildOverview } from '../src/features/overview/api/aggregate.ts';
const runtime = JSON.parse(readFileSync(resolve(process.env.OVERVIEW_RUNTIME_FILE || '../work/overview-preview-runtime.json'), 'utf8'));
const origin = runtime.baseURL || `http://127.0.0.1:${runtime.port}`;
const activityDb = new Database(join(runtime.directory, 'activities.sqlite'), { readonly: true });
const syncBefore = activityDb.prepare('SELECT COUNT(*) AS n FROM activity_sync_runs').get().n;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const sizes = [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }];
const writes = [], external = [], errors = [], results = [];
try {
  const context = await browser.newContext({ baseURL: origin, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });
  assert.equal((await context.request.get('/api/overview')).status(), 401, '未登录必须拒绝总览API');
  const signIn = await context.request.post('/api/auth/sign-in/username', { headers: { origin }, data: { username: 'overview-tech-admin', password: runtime.password } });
  assert.ok(signIn.ok());
  const read = async (path) => { const response = await context.request.get(path); assert.equal(response.status(), 200, path); return response.json(); };
  const [data, activity, geo, reputation] = await Promise.all(['/api/overview', '/api/activities', '/api/brand-influence', '/api/reputation'].map(read));
  const expected = buildOverview(activity, geo, reputation);
  assert.deepEqual(data, expected, '总览DTO与原三个业务接口的同口径统计必须完全一致');
  for (const id of ['7644930078225056564', '7644575352871106432']) {
    assert.equal(reputation.assessments.find(a => a.id === id && a.brand === 'hospital').sentiment, 'neutral');
    assert.ok(!data.reputation.alerts.some(a => a.id.endsWith(`:${id}`)), '纠错后的旧报警不能重现');
  }
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin) { external.push(url.origin); return route.abort(); }
    if (request.method() !== 'GET') { writes.push(url.pathname); return route.abort(); }
    return route.continue();
  });
  for (const viewport of sizes) {
    await page.setViewportSize(viewport);
    await page.goto('/dashboard/overview');
    await page.getByRole('heading', { name: '品牌经营总览', exact: true }).waitFor();
    const grid = page.locator('[class*="lg:grid-flow-dense"]');
    assert.equal(await grid.locator('[data-slot=card]').count(), 11);
    await page.getByRole('button', { name: '7 天', exact: true }).click();
    assert.ok(await grid.getByText('未配置目标', { exact: false }).count());
    await page.getByRole('button', { name: '30 天', exact: true }).click();
    await page.getByRole('button', { name: '12 个月', exact: true }).click();
    assert.ok((await grid.innerText()).includes(data.periods['12m'].count.toLocaleString('zh-CN')));
    assert.equal(await grid.locator('svg [d*="NaN"]').count(), 0);
    const geometry = await grid.locator('[data-slot=card]').evaluateAll(cards => cards.map(c => ({ width: c.getBoundingClientRect().width, height: c.getBoundingClientRect().height, columns: getComputedStyle(c).gridColumn })));
    results.push({ viewport, cards: geometry.length, geometry });
  }
  assert.equal(await page.getByRole('link', { name: '查看全部活动', exact: true }).getAttribute('href'), '/dashboard/activities');
  await page.getByRole('link', { name: '查看全部活动', exact: true }).click();
  await page.waitForURL('**/dashboard/activities');
  await page.goto('/dashboard/overview');
  await page.getByRole('link', { name: 'AI品牌提及率', exact: true }).click();
  await page.waitForURL('**/dashboard/brand-influence');
  await page.goto('/dashboard/overview');
  await page.getByRole('link', { name: '新媒体口碑分布', exact: true }).click();
  await page.waitForURL('**/dashboard/reputation/xiaohongshu');
  await page.goto('/dashboard/overview');
  const sentimentCard = page.locator('[data-slot=card]').filter({ has: page.getByRole('link', { name: '新媒体口碑分布', exact: true }) });
  await sentimentCard.locator('.recharts-bar-rectangle path').first().click();
  await page.waitForURL('**/dashboard/reputation/xiaohongshu');
  assert.deepEqual(writes, []); assert.deepEqual(external, []); assert.deepEqual(errors, []);
  const staff = await browser.newContext({ baseURL: origin });
  assert.ok((await staff.request.post('/api/auth/sign-in/username', { headers: { origin }, data: { username: 'overview-tech-staff', password: runtime.password } })).ok());
  const staffData = await staff.request.get('/api/overview'); assert.equal(staffData.status(), 200);
  assert.deepEqual(await staffData.json(), data);
  assert.equal((await staff.request.get('/api/employees')).status(), 403);
  assert.equal(activityDb.prepare('SELECT COUNT(*) AS n FROM activity_sync_runs').get().n, syncBefore, '不能触发活动同步');
  const models = new Database(join(runtime.directory, 'models.sqlite'), { readonly: true });
  assert.equal(models.prepare('SELECT COUNT(*) AS n FROM model_audit').get().n, 0, '不能调用模型'); models.close();
  console.log(JSON.stringify({ preview: origin + '/dashboard/overview', dataConsistency: 'passed: all 3 business APIs and all ranges', annual: { revenue: data.periods['12m'].revenue, count: data.periods['12m'].count, budget: data.periods['12m'].budget, conversion: data.periods['12m'].conversion, target: data.periods['12m'].target, completion: data.periods['12m'].completion }, geo: data.geo, reputation: data.reputation.rows, alerts: data.reputation.alerts.length, manualCorrections: 'preserved', accessChecks: 'anonymous 401; staff readonly 200; staff employees 403', periodToggles: 'passed', detailLinks: 'passed', writes, external, pageErrors: errors, newSyncRuns: 0, modelCalls: 0, results }, null, 2));
} finally { activityDb.close(); await browser.close(); }
