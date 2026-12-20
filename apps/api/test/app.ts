import { Writable } from 'node:stream';
import { Controller, Get, Module, Post } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app';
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

export async function createTestApp(opts: { logSink?: LogSink } = {}): Promise<INestApplication> {
  const sink = opts.logSink ?? { lines: [] };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule, CrashModule] })
    .overrideProvider(LOG_STREAM)
    .useValue(sinkStream(sink))
    .compile();
  const app = configureApp(moduleRef.createNestApplication({ bufferLogs: true }));
  await app.init();
  return app;
}
