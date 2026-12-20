import type { INestApplication } from '@nestjs/common';
import { Logger } from 'nestjs-pino';

import { APP_CONFIG } from './config/config';
import type { AppConfig } from './config/config';

/** Settings shared by the real server and the e2e tests. */
export function configureApp<T extends INestApplication>(app: T): T {
  const config = app.get<AppConfig>(APP_CONFIG);
  app.useLogger(app.get(Logger));
  app.getHttpAdapter().getInstance().set('trust proxy', config.trustProxy);
  app.setGlobalPrefix('v1');
  app.enableCors({ origin: config.corsOrigins, credentials: true });
  return app;
}
