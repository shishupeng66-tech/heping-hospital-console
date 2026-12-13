import { defineConfig } from '@playwright/test';
process.env.NO_PROXY = process.env.no_proxy = 'localhost,127.0.0.1,::1,[::1]';
export default defineConfig({
  testDir: './tests/reputation-phase4',
  workers: 1,
  timeout: 240000,
  reporter: 'list',
  use: {
    baseURL: process.env.REPUTATION_BASE_URL || 'http://localhost:3114',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    trace: 'off'
  }
});
