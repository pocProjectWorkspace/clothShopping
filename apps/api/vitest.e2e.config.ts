import { defineConfig } from 'vitest/config';
import { shared } from './vitest.shared';

export default defineConfig({
  ...shared,
  test: { environment: 'node', include: ['test/**/*.e2e-spec.ts'], testTimeout: 20000 },
});
