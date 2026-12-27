import { t } from '@kapda/catalog';
import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { BottomNav } from '@/components/BottomNav';
import { ConsentGate } from '@/components/ConsentGate';
import { TopBar } from '@/components/TopBar';
import { MarketRulesLoader } from '@/lib/market-rules';

import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: t('brand.name'), template: `%s · ${t('brand.name')}` },
  description: t('home.searchPlaceholder'),
};

export const viewport: Viewport = {
  themeColor: '#FFF8F3',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={plusJakarta.variable}>
      <body className="bg-cream text-ink antialiased">
        <MarketRulesLoader />
        <TopBar />
        <div className="mx-auto min-h-dvh max-w-md pb-24 md:max-w-5xl md:pb-8">{children}</div>
        {/* Reads the pathname, which is unknown while a dynamic route's shell is prerendered. */}
        <Suspense fallback={null}>
          <BottomNav />
        </Suspense>
        {/* Reads the consent cookie, so it streams in beside the page rather than mounting after hydration. */}
        <Suspense fallback={null}>
          <ConsentGate />
        </Suspense>
      </body>
    </html>
  );
}
