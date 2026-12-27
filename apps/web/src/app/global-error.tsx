'use client';

import { t } from '@kapda/catalog';
import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

/** Replaces the root layout when it throws; reports the error and offers a retry (T6.6a). */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <html lang="en">
      <body className="bg-cream text-ink antialiased">
        <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
          <h1 className="text-xl font-extrabold">{t('error.title')}</h1>
          <button
            type="button"
            onClick={reset}
            className="tap inline-flex h-11 items-center justify-center rounded-pill bg-coral px-6 text-sm font-bold text-white"
          >
            {t('error.retry')}
          </button>
        </main>
      </body>
    </html>
  );
}
