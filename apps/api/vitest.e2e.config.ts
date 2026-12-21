import { defineConfig } from 'vitest/config';

import { E2E_ENV } from './test/env';
import { shared } from './vitest.shared';

export default defineConfig({
  ...shared,
  test: {
    environment: 'node',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    testTimeout: 20000,
    // Suites that rebuild the search indexes need longer than the default 10 s before their first
    // test: one index creation on a Docker Desktop OpenSearch can take 8 s or more.
    hookTimeout: 120000,
    // e2e runs against the throwaway services from docker-compose.yml unless CI overrides.
    env: E2E_ENV,
  },
});
