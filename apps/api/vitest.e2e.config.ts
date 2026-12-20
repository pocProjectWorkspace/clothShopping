import { defineConfig } from 'vitest/config';
import { shared } from './vitest.shared';

export default defineConfig({
  ...shared,
  test: {
    environment: 'node',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    testTimeout: 20000,
    // Suites that rebuild the search indexes need longer than the default 10 s before their first test.
    hookTimeout: 60000,
    // e2e runs against the throwaway database from docker-compose.yml unless CI overrides.
    env: {
      NODE_ENV: 'test',
      DATABASE_URL:
        process.env['DATABASE_URL_TEST'] ?? 'postgres://kapda:kapda@localhost:5433/kapda_test',
      // Redis db 1 is the throwaway one; db 0 belongs to local development.
      REDIS_URL: process.env['REDIS_URL'] ?? 'redis://localhost:6380/1',
      OTP_SECRET: 'test-otp-secret-not-for-production',
      JWT_SECRET: 'test-jwt-secret-not-for-production-0000',
      JWT_REFRESH_SECRET: 'test-refresh-secret-not-for-production',
      TOTP_SECRET_KEY: 'test-totp-key-not-for-production-00000',
      OPENSEARCH_URL: process.env['OPENSEARCH_URL'] ?? 'http://localhost:9200',
      // Test indexes carry their own prefix so a run never touches the development ones.
      OPENSEARCH_INDEX_PREFIX: 'kapda_test',
      MEDIA_STORAGE: 'local',
      MEDIA_LOCAL_DIR: '.media-test',
      TRUST_PROXY: '1',
      SMS_MODE: 'fake',
    },
  },
});
