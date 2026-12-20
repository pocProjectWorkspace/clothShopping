import { describe, expect, it } from 'vitest';

import { redactPii } from './redact';

describe('redactPii', () => {
  it('replaces personal data keys at any depth and keeps everything else', () => {
    const out = redactPii({
      orderId: 'ord_1',
      customer: { Phone: '+919876543210', email: 'a@b.com', tier: 'gold' },
      shipping: { address: { line1: '12 MG Road', pincode: '560001' }, mode: 'standard' },
      lines: [{ sku: 'KP-001-M', qty: 2 }],
    });
    expect(out).toEqual({
      orderId: 'ord_1',
      customer: { Phone: '[Redacted]', email: '[Redacted]', tier: 'gold' },
      shipping: { address: '[Redacted]', mode: 'standard' },
      lines: [{ sku: 'KP-001-M', qty: 2 }],
    });
  });

  it('redacts secrets and headers', () => {
    expect(
      redactPii({ headers: { authorization: 'Bearer x', cookie: 'sid=1', accept: '*/*' } }),
    ).toEqual({
      headers: { authorization: '[Redacted]', cookie: '[Redacted]', accept: '*/*' },
    });
  });

  it('leaves primitives, errors and other class instances untouched', () => {
    const err = new Error('boom');
    class Socket {
      phone = 'not a field, a class instance';
    }
    const socket = new Socket();
    expect(redactPii('text')).toBe('text');
    expect(redactPii({ err }).err).toBe(err);
    expect(redactPii({ socket }).socket).toBe(socket);
  });
});
