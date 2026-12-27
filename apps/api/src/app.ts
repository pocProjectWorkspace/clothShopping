import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { Logger } from 'nestjs-pino';

import { APP_CONFIG } from './config/config';
import type { AppConfig } from './config/config';

/** Settings shared by the real server and the e2e tests. */
export function configureApp<T extends INestApplication>(app: T): T {
  const config = app.get<AppConfig>(APP_CONFIG);
  app.useLogger(app.get(Logger));
  const express = app.getHttpAdapter().getInstance();
  express.set('trust proxy', config.trustProxy);
  express.disable('x-powered-by');
  app.use(securityHeaders(config.nodeEnv === 'production'));
  app.setGlobalPrefix('v1');
  app.enableCors({ origin: config.corsOrigins, credentials: true });
  return app;
}

/**
 * Headers every API response carries (docs/07 7.4). The API serves JSON and the odd image, never
 * a page, so its policy forbids everything and refuses to be framed; HSTS only where TLS ends at
 * the edge in front of it.
 */
export function securityHeaders(hsts: boolean) {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (hsts)
      res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    next();
  };
}
