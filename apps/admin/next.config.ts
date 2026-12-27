import path from 'node:path';
import type { NextConfig } from 'next';

/** Container builds (the Dockerfile in each app) trace the server into .next/standalone; `next start` keeps working otherwise. */
const standalone =
  process.env['NEXT_OUTPUT_STANDALONE'] === '1'
    ? { output: 'standalone' as const, outputFileTracingRoot: path.join(__dirname, '../..') }
    : {};

/** The console is signed-in only, so every screen renders on the client after the session check. */
const nextConfig: NextConfig = {
  ...standalone,
  reactStrictMode: true,
  transpilePackages: ['@kapda/catalog', '@kapda/ui'],
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'] },
    },
  },
};

export default nextConfig;
