import { Catch, HttpException, HttpStatus } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';

import { ErrorReporter } from '../telemetry/error-reporter';

export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
  requestId: string;
  [extra: string]: unknown;
}

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

/**
 * Every error leaves the API in one shape: `{ statusCode, error, message, requestId, ...extra }`.
 * Unexpected errors are logged with their stack and answered with a generic 500.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(
    private readonly logger: PinoLogger,
    private readonly reporter: ErrorReporter,
  ) {
    this.logger.setContext(HttpExceptionFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const requestId = String(req.id ?? '');

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = toBody(status, exception.getResponse(), requestId);
      const retryAfter = (exception as { retryAfterSeconds?: unknown }).retryAfterSeconds;
      if (typeof retryAfter === 'number') res.setHeader('Retry-After', String(retryAfter));
      res.status(status).json(body);
      return;
    }

    this.logger.error(
      { err: exception, req: { id: requestId, method: req.method, url: req.url } },
      'Unhandled error',
    );
    this.reporter.captureException(exception, { requestId, method: req.method, url: req.url });
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: 500,
      error: STATUS_TEXT[500]!,
      message: 'Something went wrong',
      requestId,
    } satisfies ErrorBody);
  }
}

function toBody(status: number, response: string | object, requestId: string): ErrorBody {
  const error = STATUS_TEXT[status] ?? 'Error';
  if (typeof response === 'string')
    return { statusCode: status, error, message: response, requestId };
  const r = response as Record<string, unknown>;
  const message = Array.isArray(r['message'])
    ? (r['message'] as unknown[]).join('; ')
    : typeof r['message'] === 'string'
      ? r['message']
      : error;
  return {
    ...r,
    statusCode: status,
    error: typeof r['error'] === 'string' ? r['error'] : error,
    message,
    requestId,
  };
}
