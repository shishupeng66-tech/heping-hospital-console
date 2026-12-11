import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { createLocalAuth } from '../../src/lib/auth/core';
const base = 'http://127.0.0.1:3012';
const appOrigin = 'http://localhost:3100';
const container = `heping-model-test-${process.pid}`;
let server: Server;
let upstreamCalls = 0;
let failUpstream = false;
let upstreamDelay = 0;
let rootHeaders: Record<string, string>;
let fakeKey: string;
async function gw(path: string, method = 'GET', body?: unknown) {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...rootHeaders },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const value = await response.json();
  expect(value.success, `${method} ${path}`).toBe(true);
  return value.data;
}
test.beforeAll(async () => {
  const runtime = JSON.parse(readFileSync('../work/e2e-runtime.json', 'utf8'));
  const secret = JSON.parse(readFileSync(runtime.modelSecretPath, 'utf8'));
  fakeKey = randomBytes(25).toString('hex');
  const run = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      '-d',
      '--name',
      container,
      '-p',
      '127.0.0.1:3012:3000',
      '-e',
      'SQLITE_PATH=/data/new-api.db',
      '-e',
      `SESSION_SECRET=${randomBytes(32).toString('hex')}`,
      '-e',
      'MEMORY_CACHE_ENABLED=false',
      '-e',
      'BATCH_UPDATE_ENABLED=false',
      '-v',
      `${runtime.gatewayDataPath}:/data`,
      'calciumion/new-api:v1.0.0-rc.52'
    ],
    { encoding: 'utf8' }
  );
  expect(run.status, run.stderr).toBe(0);
  for (let n = 0; n < 40; n++) {
    try {
      await fetch(base + '/api/setup');
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  await gw('/api/setup', 'POST', {
    username: secret.username,
    password: secret.password,
    confirmPassword: secret.password,
    SelfUseModeEnabled: true,
    DemoSiteEnabled: false
  });
  const login = await gw('/api/user/login', 'POST', {
    username: secret.username,
    password: secret.password
  });
  rootHeaders = {
    Authorization: `Bearer ${login.access_token}`,
    'New-Api-User': String(login.user.id)
  };
  for (const [key, value] of Object.entries({
    RegisterEnabled: 'false',
    PasswordRegisterEnabled: 'false',
    RetryTimes: '0',
    LogConsumeEnabled: 'true',
    'fetch_setting.allow_private_ip': 'true',
    'fetch_setting.ip_filter_mode': 'false',
    'fetch_setting.allowed_ports': '["3133"]'
  }))
    await gw('/api/option/', 'PUT', { key, value });
  server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    upstreamCalls++;
    if (req.headers.authorization !== `Bearer ${fakeKey}`) {
      res.writeHead(401).end();
      return;
    }
    if (req.url?.endsWith('/models')) {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({ object: 'list', data: [{ id: 'deepseek-flash', object: 'model' }] })
      );
      return;
    }
    if (failUpstream) {
      res
        .writeHead(500, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ error: { message: 'simulated failure', type: 'server_error' } }));
      return;
    }
    await new Promise((r) => setTimeout(r, upstreamDelay));
    const input = JSON.parse(body);
    if (input.thinking?.type !== 'disabled') {
      res.writeHead(400).end();
      return;
    }
    const usage = { prompt_tokens: 15, completion_tokens: 6, total_tokens: 21 };
    if (input.stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      for (const content of ['连接', '成功']) {
        res.write(
          'data: ' +
            JSON.stringify({
              id: 'chatcmpl-test',
              object: 'chat.completion.chunk',
              created: 1,
              model: 'deepseek-flash',
              choices: [{ index: 0, delta: { content }, finish_reason: null }]
            }) +
            '\n\n'
        );
        await new Promise((r) => setTimeout(r, 50));
      }
      res.write(
        'data: ' +
          JSON.stringify({
            id: 'chatcmpl-test',
            object: 'chat.completion.chunk',
            created: 1,
            model: 'deepseek-flash',
            choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
            usage
          }) +
          '\n\n'
      );
      res.end('data: [DONE]\n\n');
    } else {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          id: 'chatcmpl-test',
          object: 'chat.completion',
          created: 1,
          model: 'deepseek-flash',
          choices: [
            { index: 0, message: { role: 'assistant', content: '连接成功' }, finish_reason: 'stop' }
          ],
          usage
        })
      );
    }
  });
  await new Promise<void>((resolve) => server.listen(3133, '0.0.0.0', resolve));
});
test.afterAll(async () => {
  server?.closeAllConnections();
  server?.close();
  spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
});
test('管理员模型配置、网关流式调用、费用归属、额度拦截和员工权限', async ({ page, browser }) => {
  const runtime = JSON.parse(readFileSync('../work/e2e-runtime.json', 'utf8'));
  const local = createLocalAuth({ ...runtime, baseURL: appOrigin });
  const password = randomBytes(24).toString('base64url');
  for (const [username, role] of [
    ['model-admin', 'admin'],
    ['model-staff', 'user']
  ] as const)
    await local.auth.api.createUser({
      body: {
        name: username,
        email: `${username}@accounts.invalid`,
        password,
        role,
        data: { username, displayUsername: username, mustChangePassword: false }
      }
    });
  local.db.exec('DELETE FROM rateLimit');
  local.db.close();
  const headers = { origin: appOrigin };
  const login = async (target: typeof page, username: string) => {
    const r = await target.request.post('/api/auth/sign-in/username', {
      headers,
      data: { username, password }
    });
    expect(r.ok()).toBeTruthy();
  };
  expect((await page.request.get('/api/models')).status()).toBe(401);
  await login(page, 'model-admin');
  await page.context().addCookies([{ name: 'sidebar_state', value: 'true', url: appOrigin }]);
  await page.goto('/dashboard/activities');
  await expect(page.getByRole('heading', { name: '活动数据', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '模型管理', exact: true })).toBeVisible();
  expect(
    (await (await page.request.get('/api/activities')).json()).parsed.activities.length
  ).toBeGreaterThan(0);
  await page.getByRole('link', { name: '模型管理', exact: true }).click();
  await expect(page.getByRole('heading', { name: '模型管理', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '模型计费', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '保存计费单价', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: '模型计费', exact: true }).click();
  const priceDialog = page.getByRole('dialog');
  await priceDialog.getByRole('button', { name: '读取当前网关单价' }).click();
  await expect(priceDialog.getByLabel(/^输出单价/)).toHaveValue('1.2');
  await priceDialog.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '添加供应商', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^供应商名称/).fill('隔离测试 DeepSeek');
  await dialog.getByLabel(/^API Key/).fill(fakeKey);
  await dialog.getByRole('button', { name: '保存供应商' }).click();
  await expect(dialog).toBeHidden();
  const overview = await (await page.request.get('/api/models')).json();
  expect(JSON.stringify(overview)).not.toContain(fakeKey);
  const channel = overview.channels.find((c: { name: string }) => c.name === '隔离测试 DeepSeek');
  expect(channel).toBeTruthy();
  // Only this disposable gateway points at the authenticated fake upstream.
  await gw('/api/channel/', 'PUT', {
    id: channel.id,
    name: channel.name,
    type: channel.type,
    models: channel.models,
    base_url: 'http://host.docker.internal:3133',
    group: 'default'
  });
  const policy = {
    label: '测试',
    channelId: channel.id,
    model: 'deepseek-flash',
    enabled: true,
    budget: 50000,
    maxInput: 2000,
    maxOutput: 64,
    concurrency: 1,
    timeout: 5,
    rpm: 30
  };
  for (const moduleId of ['ai-chat', 'connection-test']) {
    const response = await page.request.post('/api/models', {
      headers,
      data: { action: 'policy', value: { ...policy, module: moduleId } }
    });
    expect(await response.text()).toContain('success');
  }
  const conn = await page.request.post('/api/models', { headers, data: { action: 'test' } });
  expect(await conn.json()).toMatchObject({
    success: true,
    text: '连接成功',
    inputTokens: 15,
    outputTokens: 6
  });
  await page.reload();
  await page.getByRole('button', { name: '配置 AI 对话', exact: true }).click();
  dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel(/^最大输出/)).toHaveValue('64');
  await dialog.getByRole('button', { name: '保存业务配置', exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: '编辑模型与密钥', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '从供应商获取模型列表' }).click();
  await expect(dialog.getByLabel(/^启用的模型列表/)).toHaveValue('deepseek-flash');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: 'deepseek-flash', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'deepseek-flash · 默认', exact: true })
  ).toBeVisible();
  await page.goto('/dashboard/ai-chat');
  await page.getByLabel('输入问题').fill('你好');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.getByText('连接成功', { exact: true })).toBeVisible();
  await expect(page.getByText('就绪', { exact: true })).toBeVisible();
  await page.getByLabel('输入问题').fill('继续');
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await expect(page.getByText('连接成功', { exact: true })).toHaveCount(2);
  await expect(page.getByText('就绪', { exact: true })).toBeVisible();
  await page.request.post('/api/models', { headers, data: { action: 'reconcile' } });
  const after = await (await page.request.get('/api/models')).json();
  expect(after.logs.filter((l: { status: string }) => l.status === 'success').length).toBe(3);
  expect(after.billing.tokens).toBe(63);
  expect(after.billing.quota).toBeGreaterThan(0);
  expect(
    after.logs.every(
      (l: { employee: string; gateway_id: string }) =>
        l.employee.includes('model-admin') && !!l.gateway_id
    )
  ).toBeTruthy();
  expect(
    after.policies.every((p: { gatewayRemaining: number }) => p.gatewayRemaining < policy.budget)
  ).toBeTruthy();
  const staffContext = await browser.newContext({ baseURL: appOrigin });
  const staff = await staffContext.newPage();
  await login(staff, 'model-staff');
  expect((await staff.request.get('/api/models')).status()).toBe(403);
  expect(
    (await staff.request.post('/api/models', { headers, data: { action: 'test' } })).status()
  ).toBe(403);
  await staff.goto('/dashboard/system/models');
  await expect(staff).toHaveURL(/dashboard\/overview/);
  const staffCall = await staff.request.post('/api/ai-chat', {
    headers,
    data: { messages: [{ role: 'user', parts: [{ type: 'text', text: '员工对话' }] }] }
  });
  expect(staffCall.ok()).toBeTruthy();
  expect(await staffCall.text()).toContain('text-delta');
  const update = async (value: Record<string, unknown>) => {
    const r = await page.request.post('/api/models', {
      headers,
      data: { action: 'policy', value: { ...policy, module: 'ai-chat', ...value } }
    });
    expect(r.ok(), await r.text()).toBeTruthy();
  };
  const ask = (target = page, text = '额度测试') =>
    target.request.post('/api/ai-chat', {
      headers,
      data: { messages: [{ role: 'user', parts: [{ type: 'text', text }] }] }
    });
  await update({ budget: 0 });
  const before = upstreamCalls;
  const blocked = await ask(staff);
  expect(blocked.status()).toBe(429);
  expect(await blocked.text()).toContain('额度不足');
  expect(upstreamCalls).toBe(before);
  const token = (await gw('/api/token/?p=1&page_size=100')).items.find(
    (t: { name: string }) => t.name === 'heping-ai-chat'
  );
  const key = await gw(`/api/token/${token.id}/key`, 'POST');
  const direct = await fetch(base + '/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key.key}` },
    body: JSON.stringify({
      model: 'deepseek-flash',
      messages: [{ role: 'user', content: 'blocked' }]
    })
  });
  expect(direct.status).toBeGreaterThanOrEqual(400);
  expect(upstreamCalls).toBe(before);
  await update({ budget: 50000, enabled: false });
  expect((await ask()).status()).toBe(403);
  await update({ budget: 50000, maxInput: 256 });
  expect((await ask(page, '长'.repeat(1000))).status()).toBe(413);
  await update({ budget: 50000 });
  failUpstream = true;
  const prior = upstreamCalls;
  const failed = await ask();
  await failed.text();
  expect(upstreamCalls - prior).toBe(1);
  failUpstream = false;
  upstreamDelay = 1000;
  const first = ask();
  await new Promise((r) => setTimeout(r, 300));
  expect((await ask(staff)).status()).toBe(429);
  await (await first).text();
  upstreamDelay = 0;
  upstreamDelay = 6500;
  const timeoutStart = Date.now();
  const timeoutResponse = await ask();
  await timeoutResponse.text();
  expect(Date.now() - timeoutStart).toBeLessThan(10000);
  upstreamDelay = 0;
  const timeoutOverview = await (await page.request.get('/api/models')).json();
  expect(['aborted', 'error']).toContain(timeoutOverview.logs[0].status);
  expect(timeoutOverview.logs[0].charged).toBeGreaterThan(0);
  const policiesBefore = await (await page.request.get('/api/models')).json();
  spawnSync('docker', ['restart', container], { stdio: 'ignore' });
  for (let i = 0; i < 30; i++) {
    try {
      await fetch(base + '/api/setup');
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  // Session tokens are persisted in this pinned gateway; application config remains in its own SQLite.
  const afterRestart = await (await page.request.get('/api/models')).json();
  expect(afterRestart.ready).toBe(true);
  expect(
    afterRestart.policies.map((p: { module: string; budget: number }) => [p.module, p.budget])
  ).toEqual(
    policiesBefore.policies.map((p: { module: string; budget: number }) => [p.module, p.budget])
  );
  const registration = await fetch(base + '/api/user/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'outsider', password: randomBytes(24).toString('hex') })
  });
  expect((await registration.json()).success).toBe(false);
  expect(
    (
      await page.request.post('/api/models', {
        headers: { origin: 'https://invalid.example' },
        data: { action: 'test' }
      })
    ).status()
  ).toBe(403);
  await staffContext.close();
});
