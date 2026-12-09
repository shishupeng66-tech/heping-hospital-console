import { defineConfig } from '@playwright/test';
// Keep local test traffic out of any system proxy.
process.env.NO_PROXY = process.env.no_proxy = 'localhost,127.0.0.1,::1,[::1]';
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  timeout: 120000,
  use: {
    baseURL: 'http://localhost:3100',
    headless: true,
    channel: 'chrome',
    trace: 'off',
    screenshot: 'off'
  },
  webServer: {
    command: 'node scripts/e2e-server.mjs',
    url: 'http://[::1]:3100/auth/sign-in',
    reuseExistingServer: false,
    timeout: 120000
  }
});
