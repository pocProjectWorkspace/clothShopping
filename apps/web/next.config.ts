import path from 'node:path';
import type { NextConfig } from 'next';

/** Container builds (the Dockerfile in each app) trace the server into .next/standalone; `next start` keeps working otherwise. */
const standalone =
  process.env['NEXT_OUTPUT_STANDALONE'] === '1'
    ? { output: 'standalone' as const, outputFileTracingRoot: path.join(__dirname, '../..') }
    : {};

/**
 * Security headers (T6.8a, docs/07 7.4). Pages are statically shelled and streamed, so the
 * policy is fixed per build rather than per request (a nonce would force every page dynamic):
 * scripts and styles may be inline, as Next's streaming needs, but may only come from this
 * origin; images and data from the API and the CDN; nothing may frame the site.
 */
function securityHeaders() {
  const origin = (value: string | undefined) => {
    try {
      return value ? new URL(value).origin : null;
    } catch {
      return null;
    }
  };
  const api = origin(process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:4000');
  const cdn = process.env['NEXT_PUBLIC_CDN_HOST']
    ? `https://${process.env['NEXT_PUBLIC_CDN_HOST']}`
    : null;
  const sentry = origin(process.env['NEXT_PUBLIC_SENTRY_DSN']);
  const production = process.env['NODE_ENV'] === 'production';
  const list = (...parts: (string | null)[]) => parts.filter(Boolean).join(' ');
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${production ? '' : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${list("'self'", 'data:', 'blob:', api, cdn)}`,
    "font-src 'self'",
    `connect-src ${list("'self'", api, sentry)}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    production ? 'upgrade-insecure-requests' : null,
  ]
    .filter(Boolean)
    .join('; ');
  return [
    { key: 'Content-Security-Policy', value: csp },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
    ...(production
      ? [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ]
      : []),
  ];
}

const nextConfig: NextConfig = {
  ...standalone,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders() }];
  },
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
