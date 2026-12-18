import type { INestApplication } from '@nestjs/common';

/** Settings shared by the real server and the e2e tests. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix('v1');
  app.enableCors({ origin: [/^https?:\/\/localhost(:\d+)?$/], credentials: true });
  return app;
}
