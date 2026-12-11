import { defineConfig } from '@playwright/test';
process.env.NO_PROXY = process.env.no_proxy = 'localhost,127.0.0.1,::1,[::1]';
export default defineConfig({
  testDir: './tests/activity-e2e',
  workers: 1,
  timeout: 120000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3101',
    headless: true,
    channel: 'chrome',
    trace: 'off',
    screenshot: 'off',
    colorScheme: 'light'
  },
  webServer: {
    command: 'node --env-file-if-exists=.env.local scripts/activities-e2e-server.mjs',
    url: 'http://[::1]:3101/auth/sign-in',
    reuseExistingServer: false,
    timeout: 120000
  }
});
