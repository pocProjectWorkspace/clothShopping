import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@kapda/catalog': resolve(__dirname, '../../packages/catalog/src/index.ts'),
      '@kapda/ui/tokens': resolve(__dirname, '../../packages/ui/src/tokens.ts'),
      '@kapda/ui/otp': resolve(__dirname, '../../packages/ui/src/otp.ts'),
    },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
