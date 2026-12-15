import { defineConfig } from '@playwright/test';
process.env.NO_PROXY = process.env.no_proxy = 'localhost,127.0.0.1,::1,[::1]';
export default defineConfig({
  testDir: './tests/social-preview',
  workers: 1,
  timeout: 90000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3118',
    channel: 'chrome',
    headless: true,
    trace: 'off',
    screenshot: 'off',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai'
  }
});
