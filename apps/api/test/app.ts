import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { Queue } from 'bullmq';
import { Controller, Get, Module, Post } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { TestingModuleBuilder } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app';
import { APP_CONFIG, loadConfig } from '../src/config/config';
import type { AppConfig } from '../src/config/config';
import {
  NOTIFICATIONS_QUEUE_NAME,
  ORDERS_QUEUE_NAME,
  PAYMENTS_QUEUE_NAME,
  REFUNDS_QUEUE_NAME,
  INVENTORY_QUEUE_NAME,
  CATALOGUE_SYNC_QUEUE_NAME,
  queueConnection,
} from '../src/jobs/queue.module';
import { LOG_STREAM } from '../src/logging/logging.module';

export interface LogSink {
  lines: string[];
}

/** Test-only route that throws, so the suite can see how an unexpected error is handled. */
@Controller('__crash')
class CrashController {
  @Get()
  get(): never {
    throw new Error('boom');
  }

  @Post()
  post(): never {
    throw new Error('boom');
  }
}

@Module({ controllers: [CrashController] })
class CrashModule {}

function sinkStream(sink: LogSink): Writable {
  return new Writable({
    write(chunk, _enc, cb) {
      for (const line of String(chunk).split('\n')) if (line.trim()) sink.lines.push(line);
      cb();
    },
  });
}

export interface TestAppOptions {
  logSink?: LogSink;
  /** Adjust the parsed configuration for this app only, e.g. a private search index prefix. */
  config?: (base: AppConfig) => AppConfig;
  /** Swap providers (fakes for sinks and partners) before the module compiles. */
  override?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

/**
 * Every test app gets its own BullMQ key prefix: suites run in parallel against one Redis, and a
 * worker in another suite's app must never take this app's jobs (its fakes would never see the
 * message). The prefix's keys are removed when the app closes.
 */
export async function createTestApp(opts: TestAppOptions = {}): Promise<INestApplication> {
  const sink = opts.logSink ?? { lines: [] };
  const prefix = `t${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  process.env['QUEUE_PREFIX'] = prefix;
  let builder = Test.createTestingModule({ imports: [AppModule, CrashModule] })
    .overrideProvider(LOG_STREAM)
    .useValue(sinkStream(sink));
  if (opts.config) {
    builder = builder.overrideProvider(APP_CONFIG).useValue(opts.config(loadConfig(process.env)));
  }
  if (opts.override) builder = opts.override(builder);
  const moduleRef = await builder.compile();
  const app = configureApp(moduleRef.createNestApplication({ bufferLogs: true, rawBody: true }));
  await app.init();
  const close = app.close.bind(app);
  app.close = async () => {
    await close();
    await removeQueues(prefix);
  };
  return app;
}

async function removeQueues(prefix: string): Promise<void> {
  const connection = queueConnection(E2E_REDIS_URL);
  for (const name of [
    PAYMENTS_QUEUE_NAME,
    ORDERS_QUEUE_NAME,
    REFUNDS_QUEUE_NAME,
    NOTIFICATIONS_QUEUE_NAME,
    INVENTORY_QUEUE_NAME,
    CATALOGUE_SYNC_QUEUE_NAME,
  ]) {
    const queue = new Queue(name, { connection, prefix });
    try {
      await queue.obliterate({ force: true });
    } finally {
      await queue.close();
    }
  }
}

const E2E_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380/1';
