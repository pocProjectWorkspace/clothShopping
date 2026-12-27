import { describe, expect, it } from 'vitest';

import { REDACTED, redactPii, scrubErrorEvent } from './redact.js';

describe('redactPii', () => {
  it('replaces personal and secret keys at any depth and leaves the rest', () => {
    const out = redactPii({
      requestId: 'r1',
      body: { phone: '+919876543210', items: [{ sku: 'K1', address: { line1: 'x' } }] },
    });
    expect(out).toEqual({
      requestId: 'r1',
      body: { phone: REDACTED, items: [{ sku: 'K1', address: REDACTED }] },
    });
  });
});

describe('scrubErrorEvent', () => {
  it('drops request bodies, headers, cookies, query strings and the user before an event leaves', () => {
    const event = scrubErrorEvent({
      message: 'boom',
      request: {
        url: 'https://kapda.in/account?phone=%2B919876543210',
        method: 'POST',
        headers: { authorization: 'Bearer t', cookie: 'a=b' },
        cookies: { a: 'b' },
        data: { phone: '+919876543210' },
        query_string: 'phone=1',
      },
      user: { id: 'u1', ip_address: '1.2.3.4', email: 'a@b.c' },
      extra: { requestId: 'r1', body: { email: 'a@b.c' } },
      contexts: { state: { token: 'xyz', step: 2 } },
      breadcrumbs: [{ category: 'fetch', data: { url: 'https://api/x?otp=1234', method: 'GET' } }],
    });
    expect(event.request).toEqual({ url: 'https://kapda.in/account', method: 'POST' });
    expect(event.user).toEqual({ id: 'u1' });
    expect(event.extra).toEqual({ requestId: 'r1', body: { email: REDACTED } });
    expect(event.contexts).toEqual({ state: { token: REDACTED, step: 2 } });
    expect(event.breadcrumbs).toEqual([
      { category: 'fetch', data: { url: 'https://api/x', method: 'GET' } },
    ]);
    expect(JSON.stringify(event)).not.toContain('9876543210');
  });
});
