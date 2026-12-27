import * as Sentry from '@sentry/nextjs';

/** Browser side (T6.6a). Nothing is sent until NEXT_PUBLIC_SENTRY_DSN is set. */
const dsn = process.env['NEXT_PUBLIC_SENTRY_DSN'];
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env['NODE_ENV'],
    tracesSampleRate: 0,
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
