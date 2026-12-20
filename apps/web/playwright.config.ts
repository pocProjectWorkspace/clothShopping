import { defineConfig, devices } from '@playwright/test';

const port = 3100;
const apiUrl = process.env['API_URL'] ?? 'http://localhost:4000';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: process.env['CI'] ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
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
