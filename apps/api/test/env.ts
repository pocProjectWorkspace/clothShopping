/**
 * Environment for the e2e suite, shared by vitest.e2e.config.ts (test workers) and
 * test/global-setup.ts (main process). CI overrides the connection strings.
 */
export const E2E_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  DATABASE_URL:
    process.env['DATABASE_URL_TEST'] ?? 'postgres://kapda:kapda@localhost:5433/kapda_test',
  // Redis db 1 is the throwaway one; db 0 belongs to local development.
  REDIS_URL: process.env['REDIS_URL'] ?? 'redis://localhost:6380/1',
  OPENSEARCH_URL: process.env['OPENSEARCH_URL'] ?? 'http://localhost:9200',
  // Test indexes carry their own prefix so a run never touches the development ones.
  OPENSEARCH_INDEX_PREFIX: 'kapda_test',
  OTP_SECRET: 'test-otp-secret-not-for-production',
  JWT_SECRET: 'test-jwt-secret-not-for-production-0000',
  JWT_REFRESH_SECRET: 'test-refresh-secret-not-for-production',
  TOTP_SECRET_KEY: 'test-totp-key-not-for-production-00000',
  MEDIA_STORAGE: 'local',
  MEDIA_LOCAL_DIR: '.media-test',
  TRUST_PROXY: '1',
  // Suites run in parallel from one address; the security suite sets its own low limits.
  RATE_LIMIT_CHECKOUT_PER_MINUTE: '100000',
  RATE_LIMIT_SEARCH_PER_MINUTE: '100000',
  SMS_MODE: 'fake',
  // Low-stock alerts (T5.6a) go to this inbox through the fake email provider.
  STOCK_ALERT_EMAIL: 'warehouse@example.com',
};
