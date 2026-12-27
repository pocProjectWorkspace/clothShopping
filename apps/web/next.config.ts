import path from 'node:path';
import type { NextConfig } from 'next';

/** Container builds (the Dockerfile in each app) trace the server into .next/standalone; `next start` keeps working otherwise. */
const standalone =
  process.env['NEXT_OUTPUT_STANDALONE'] === '1'
    ? { output: 'standalone' as const, outputFileTracingRoot: path.join(__dirname, '../..') }
    : {};

const nextConfig: NextConfig = {
  ...standalone,
  cacheComponents: true,
  partialPrefetching: true,
  reactStrictMode: true,
  transpilePackages: ['@kapda/catalog', '@kapda/ui'],
  cacheLife: {
    /**
     * API reads: fresh within a minute, and with `expire` under five minutes they are left out
     * of prerenders, so pages fetch at request time and `next build` needs no running API.
     */
    catalogue: { stale: 60, revalidate: 60, expire: 240 },
  },
  images: {
    // Product media served by the API in development (MEDIA_STORAGE=local) or by the CDN.
    remotePatterns: [
      { protocol: 'http', hostname: 'localhost', port: '4000', pathname: '/v1/media/**' },
      ...(process.env['NEXT_PUBLIC_CDN_HOST']
        ? [{ protocol: 'https' as const, hostname: process.env['NEXT_PUBLIC_CDN_HOST'] }]
        : []),
    ],
    // Next refuses to optimise images from a loopback host unless told so; only development and
    // browser tests point the API at localhost, production media comes from the CDN.
    ...(process.env['NEXT_PUBLIC_CDN_HOST'] ? {} : { dangerouslyAllowLocalIP: true }),
  },
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'] },
    },
  },
};

export default nextConfig;
