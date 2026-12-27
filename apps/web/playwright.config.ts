import { defineConfig, devices } from '@playwright/test';

const port = 3100;
const apiUrl = process.env['API_URL'] ?? 'http://localhost:4000';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  // A laptop running the API, Next.js and Chromium at once can stall for a few seconds.
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // CI keeps an HTML report next to the retained traces so a failure can be replayed.
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
    // The cookie banner has been answered already; legal.spec.ts clears this to test it.
    storageState: './e2e/storage-state.json',
  },
  projects: [{ name: 'mobile-chromium', use: { ...devices['Pixel 7'] } }],
  webServer: [
    {
      // The API, built beforehand (`pnpm --filter api build`), reading apps/api/.env locally and
      // the job environment in CI. A dev server already on :4000 is reused locally.
      command: 'node dist/main.js',
      cwd: '../api',
      url: `${apiUrl}/v1/health`,
      reuseExistingServer: !process.env['CI'],
      timeout: 60_000,
      // The sign-in test requests a code on every run; the real limit (5 an hour per IP) is
      // covered by the API's own e2e tests. A dev API started by hand keeps the real limit.
      env: { OTP_REQUESTS_PER_HOUR: '1000' },
    },
    {
      command: `npx next start --port ${port}`,
      url: `http://localhost:${port}`,
      reuseExistingServer: !process.env['CI'],
      timeout: 60_000,
      env: { API_URL: apiUrl, NEXT_PUBLIC_API_URL: apiUrl },
    },
  ],
});
