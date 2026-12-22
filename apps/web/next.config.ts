import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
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
  },
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'] },
    },
  },
};

export default nextConfig;
