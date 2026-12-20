import { defineConfig } from 'vitest/config';
import { shared } from './vitest.shared';

export default defineConfig({
  ...shared,
  test: {
    environment: 'node',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    testTimeout: 20000,
    // e2e runs against the throwaway database from docker-compose.yml unless CI overrides.
    env: {
      NODE_ENV: 'test',
      DATABASE_URL:
        process.env['DATABASE_URL_TEST'] ?? 'postgres://kapda:kapda@localhost:5433/kapda_test',
      REDIS_URL: process.env['REDIS_URL'] ?? 'redis://localhost:6380',
      OTP_SECRET: 'test-otp-secret-not-for-production',
      TRUST_PROXY: '1',
      SMS_MODE: 'fake',
    },
  },
});
