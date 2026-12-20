import { describe, expect, it } from 'vitest';

import { hashRefreshToken, newRefreshToken } from './refresh-token';

describe('refresh tokens', () => {
  it('are long, URL-safe, unique and stored only as a keyed hash', () => {
    const a = newRefreshToken();
    const b = newRefreshToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43,}$/);
    expect(a).not.toBe(b);
    const hash = hashRefreshToken(a, 'secret-1');
    expect(hash).toBe(hashRefreshToken(a, 'secret-1'));
    expect(hash).not.toBe(hashRefreshToken(a, 'secret-2'));
    expect(hash).not.toContain(a.slice(0, 10));
  });
});
