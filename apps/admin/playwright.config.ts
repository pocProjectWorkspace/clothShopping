import { defineConfig, devices } from '@playwright/test';

const port = 3100;
const apiUrl = process.env['API_URL'] ?? 'http://localhost:4000';
const webUrl = process.env['WEB_URL'] ?? 'http://localhost:3000';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
  },
  // Staff use the console on a laptop or a warehouse tablet, so it is tested at desktop width.
  projects: [{ name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node dist/main.js',
      cwd: '../api',
      url: `${apiUrl}/v1/health`,
      reuseExistingServer: !process.env['CI'],
      timeout: 60_000,
      env: { OTP_REQUESTS_PER_HOUR: '1000' },
    },
    {
      command: `npx next start --port ${port}`,
      url: `http://localhost:${port}/login`,
      reuseExistingServer: !process.env['CI'],
      timeout: 60_000,
      env: { NEXT_PUBLIC_API_URL: apiUrl, NEXT_PUBLIC_WEB_URL: webUrl },
    },
    // The shopper site, so the products test can see what it published.
    {
      command: `npx next start --port ${new URL(webUrl).port || '3000'}`,
      cwd: '../web',
      url: `${webUrl}/`,
      reuseExistingServer: !process.env['CI'],
      timeout: 60_000,
      env: { NEXT_PUBLIC_API_URL: apiUrl },
    },
  ],
});
