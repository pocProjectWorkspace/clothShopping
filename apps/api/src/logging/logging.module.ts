import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { LoggerModule } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import type { Options } from 'pino-http';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { redactPii } from './redact';

/** Where log lines go. Production writes to stdout; tests swap in an in-memory stream. */
export const LOG_STREAM = Symbol('LogStream');

const REQUEST_ID_HEADER = 'x-request-id';
const SAFE_REQUEST_ID = /^[A-Za-z0-9_.:-]{1,128}$/;

/** Reuses a well-formed caller request id, otherwise mints one, and echoes it on the response. */
export function requestId(req: IncomingMessage, res: ServerResponse): string {
  const header = req.headers[REQUEST_ID_HEADER];
  const incoming = Array.isArray(header) ? header[0] : header;
  const id = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', id);
  return id;
}

export function pinoHttpOptions(config: AppConfig): Options {
  return {
    level: config.logLevel,
    genReqId: requestId,
    // Request and response summaries only: never the body, never raw headers beyond what pino
    // serialises, and anything personal under a known key is replaced before it is written.
    // pino-http hands over the already-serialised request and response (plain objects), so
    // cookies, authorization and set-cookie headers are redacted before they are written.
    // They carry a prototype, so spread them into plain objects first (dropping `raw`).
    serializers: { req: (req) => redactPii({ ...req }), res: (res) => redactPii({ ...res }) },
    formatters: {
      level: (label) => ({ level: label }),
      log: (obj) => redactPii(obj),
    },
    customProps: () => ({ service: 'api', market: undefined }),
    customSuccessMessage: (req, res) => `${req.method} ${req.url} ${res.statusCode}`,
    customErrorMessage: (req, res) => `${req.method} ${req.url} ${res.statusCode}`,
  };
}

@Module({
  providers: [{ provide: LOG_STREAM, useValue: process.stdout }],
  exports: [LOG_STREAM],
})
class LogStreamModule {}

@Module({
  imports: [
    LoggerModule.forRootAsync({
      imports: [LogStreamModule],
      inject: [APP_CONFIG, LOG_STREAM],
      useFactory: (config: AppConfig, stream: DestinationStream) => ({
        pinoHttp: [pinoHttpOptions(config), stream],
      }),
    }),
  ],
  exports: [LoggerModule],
})
export class LoggingModule {}
