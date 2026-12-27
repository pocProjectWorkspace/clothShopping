import { describe, expect, it } from 'vitest';

import { ErrorReporter } from './error-reporter';

describe('ErrorReporter', () => {
  it('does nothing without a sink and reports with redacted context when one is configured', () => {
    const silent = new ErrorReporter(null);
    expect(silent.captureException(new Error('x'), { phone: '+919876543210' })).toBe(false);

    const captured: { error: unknown; context: Record<string, unknown> }[] = [];
    const reporter = new ErrorReporter({
      captureException: (error, context) => {
        captured.push({ error, context });
      },
    });
    const err = new Error('boom');
    expect(
      reporter.captureException(err, {
        requestId: 'req-1',
        body: { phone: '+919876543210', line1: '12 MG Road' },
      }),
    ).toBe(true);
    expect(captured).toHaveLength(1);
    expect(captured[0]!.error).toBe(err);
    expect(captured[0]!.context['requestId']).toBe('req-1');
    expect(JSON.stringify(captured[0]!.context)).not.toContain('9876543210');
    expect(JSON.stringify(captured[0]!.context)).not.toContain('MG Road');
  });
});
