import './telemetry/start';
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import { configureApp } from './app';
import { APP_CONFIG, ConfigError, loadConfig } from './config/config';
import type { AppConfig } from './config/config';

/** Loads apps/api/.env in development. Deployed environments inject variables directly. */
function loadDotEnv(): void {
  const file = resolve(process.cwd(), '.env');
  if (existsSync(file)) process.loadEnvFile(file);
}

async function bootstrap(): Promise<void> {
  loadDotEnv();
  // Validate before Nest boots so a bad environment prints one clear message, not a stack trace.
  loadConfig();
  const app = configureApp(
    await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true }),
  );
  const config = app.get<AppConfig>(APP_CONFIG);
  app.enableShutdownHooks();
  await app.listen(config.port);
}

bootstrap().catch((err: unknown) => {
  if (err instanceof ConfigError) {
    console.error(err.message);
  } else {
    console.error(err);
  }
  process.exit(1);
});
