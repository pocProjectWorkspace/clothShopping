import { resolve } from 'node:path';
import swc from 'unplugin-swc';

/** Shared Vitest settings: SWC for decorator metadata, catalog source aliased so no build is needed. */
export const shared = {
  plugins: [
    swc.vite({
      jsc: {
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
        target: 'es2022',
      },
      module: { type: 'es6' },
    }),
  ],
  resolve: {
    alias: {
      '@kapda/catalog': resolve(__dirname, '../../packages/catalog/src/index.ts'),
    },
  },
};
