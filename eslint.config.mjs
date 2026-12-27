import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

import noHardcodedCopy from './scripts/eslint/no-hardcoded-copy.mjs';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      '**/next-env.d.ts',
      '**/playwright-report/**',
      '**/test-results/**',
      '**/.expo/**',
      '**/expo-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Shopper, console and mobile copy comes from the en message file through t() (docs/04).
    files: ['apps/web/src/**/*.tsx', 'apps/admin/src/**/*.tsx', 'apps/mobile/**/*.tsx'],
    ignores: ['**/*.test.tsx', '**/*.spec.tsx', 'apps/mobile/node_modules/**'],
    plugins: { kapda: { rules: { 'no-hardcoded-copy': noHardcodedCopy } } },
    rules: { 'kapda/no-hardcoded-copy': 'error' },
  },
  {
    // Nest relies on decorator metadata, so classes used in decorated signatures are runtime imports.
    files: ['apps/api/**/*.ts'],
    languageOptions: {
      parserOptions: { emitDecoratorMetadata: true, experimentalDecorators: true },
    },
  },
  prettier,
);
