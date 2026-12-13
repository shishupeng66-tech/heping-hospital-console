import { defineConfig } from '@playwright/test';
process.env.NO_PROXY = process.env.no_proxy = 'localhost,127.0.0.1,::1,[::1]';
export default defineConfig({
  testDir: './tests/reputation-e2e',
  workers: 1,
  timeout: 120000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3104',
    headless: true,
    channel: 'chrome',
    trace: 'off',
    screenshot: 'off',
    viewport: { width: 1440, height: 1000 }
  },
  webServer: {
    command: 'node --env-file-if-exists=.env.local scripts/reputation-e2e-server.mjs',
    url: 'http://[::1]:3104/auth/sign-in',
    reuseExistingServer: false,
    timeout: 120000
  }
});
