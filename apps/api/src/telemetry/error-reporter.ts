import { Inject, Injectable, Optional } from '@nestjs/common';

import { redactPii } from '../logging/redact';

/** Where unhandled errors go (Sentry in deployed environments, a fake in tests, nothing locally). */
export interface ErrorSink {
  captureException(error: unknown, context: Record<string, unknown>): void;
}

export const ERROR_SINK = Symbol('ErrorSink');

@Injectable()
export class ErrorReporter {
  constructor(@Optional() @Inject(ERROR_SINK) private readonly sink: ErrorSink | null = null) {}

  /** Reports with personal data removed from the context. Returns false when nothing is configured. */
  captureException(error: unknown, context: Record<string, unknown> = {}): boolean {
    if (!this.sink) return false;
    this.sink.captureException(error, redactPii(context));
    return true;
  }
}
