import { defineConfig } from '@playwright/test';
process.env.NO_PROXY = process.env.no_proxy = 'localhost,127.0.0.1,::1,[::1]';
export default defineConfig({
  testDir: './tests/geo-phase3',
  workers: 1,
  timeout: 120000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3113',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    trace: 'off'
  },
  webServer: {
    command: 'node scripts/geo-preview-server.mjs',
    url: 'http://localhost:3113/auth/sign-in',
    reuseExistingServer: true,
    timeout: 120000
  }
});
