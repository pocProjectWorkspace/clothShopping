import { describe, expect, it } from 'vitest';

import { signAccessToken, verifyAccessToken } from './jwt';

const secret = 'a'.repeat(32);
const now = new Date('2026-06-01T10:00:00Z');

describe('access tokens', () => {
  it('signs a 15-minute HS256 token with the user id and roles', async () => {
    const token = await signAccessToken(
      { userId: 'u1', roles: ['shopper'], market: 'IN' },
      secret,
      now,
    );
    const claims = await verifyAccessToken(token, secret, now);
    expect(claims).toMatchObject({ sub: 'u1', roles: ['shopper'], market: 'IN' });
    expect(claims.exp - claims.iat).toBe(15 * 60);
  });

  it('rejects a tampered token, a wrong secret and an expired token', async () => {
    const token = await signAccessToken(
      { userId: 'u1', roles: ['shopper'], market: 'IN' },
      secret,
      now,
    );
    const [h, p, s] = token.split('.');
    const tampered = `${h}.${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p!, 'base64url').toString()), roles: ['admin'] })).toString('base64url')}.${s}`;
    await expect(verifyAccessToken(tampered, secret, now)).rejects.toThrow();
    await expect(verifyAccessToken(token, 'b'.repeat(32), now)).rejects.toThrow();
    const later = new Date(now.getTime() + 16 * 60 * 1000);
    await expect(verifyAccessToken(token, secret, later)).rejects.toThrow(/exp/i);
    await expect(verifyAccessToken('not.a.jwt', secret, now)).rejects.toThrow();
  });
});
