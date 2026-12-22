import type { NextConfig } from 'next';

/** The console is signed-in only, so every screen renders on the client after the session check. */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@kapda/catalog', '@kapda/ui'],
  turbopack: {
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'] },
    },
  },
};

export default nextConfig;
