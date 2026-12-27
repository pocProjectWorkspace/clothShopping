import { scrubErrorEvent } from '@kapda/catalog';
import * as Sentry from '@sentry/nextjs';

/** Browser side (T6.6a). Nothing is sent until NEXT_PUBLIC_SENTRY_DSN is set. */
const dsn = process.env['NEXT_PUBLIC_SENTRY_DSN'];
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env['NODE_ENV'],
    tracesSampleRate: 0,
    // Nothing personal leaves the browser or server: bodies, headers, cookies, query strings.
    beforeSend: (event) => scrubErrorEvent(event),
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
