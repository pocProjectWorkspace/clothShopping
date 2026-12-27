import { scrubErrorEvent } from '@kapda/catalog';
import type * as SentryNs from '@sentry/nextjs';

/**
 * Browser side (T6.6a). Sentry is loaded only when NEXT_PUBLIC_SENTRY_DSN is set, and then
 * lazily, so shoppers never download it ahead of the page (T6.7b budgets).
 */
const dsn = process.env['NEXT_PUBLIC_SENTRY_DSN'];

const sentry: Promise<typeof SentryNs> | null = dsn
  ? import('@sentry/nextjs').then((Sentry) => {
      Sentry.init({
        dsn,
        environment: process.env['NODE_ENV'],
        tracesSampleRate: 0,
        // Nothing personal leaves the browser: bodies, headers, cookies, query strings.
        beforeSend: (event) => scrubErrorEvent(event),
      });
      return Sentry;
    })
  : null;

export function onRouterTransitionStart(
  url: string,
  navigationType: 'push' | 'replace' | 'traverse',
): void {
  if (sentry)
    void sentry.then((Sentry) => Sentry.captureRouterTransitionStart(url, navigationType));
}
