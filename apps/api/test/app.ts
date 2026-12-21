import { Writable } from 'node:stream';
import { Controller, Get, Module, Post } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app';
import { APP_CONFIG, loadConfig } from '../src/config/config';
import type { AppConfig } from '../src/config/config';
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
}

export async function createTestApp(opts: TestAppOptions = {}): Promise<INestApplication> {
  const sink = opts.logSink ?? { lines: [] };
  let builder = Test.createTestingModule({ imports: [AppModule, CrashModule] })
    .overrideProvider(LOG_STREAM)
    .useValue(sinkStream(sink));
  if (opts.config) {
    builder = builder.overrideProvider(APP_CONFIG).useValue(opts.config(loadConfig(process.env)));
  }
  const moduleRef = await builder.compile();
  const app = configureApp(moduleRef.createNestApplication({ bufferLogs: true, rawBody: true }));
  await app.init();
  return app;
}
