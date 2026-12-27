import { describe, expect, it } from 'vitest';

import { signAccessToken, verifyAccessToken } from './jwt';
import { keyRing } from './key-ring';
import { hashRefreshToken, refreshTokenMatches } from './refresh-token';
import { openSecret, sealSecret } from './secret-box';

const ring = keyRing('new-secret-0123456789abcdef0123456789,old-secret-0123456789abcdef0123456789');

describe('keyRing', () => {
  it('splits a comma-separated setting into the current key first and the previous ones after', () => {
    expect(ring).toEqual([
      'new-secret-0123456789abcdef0123456789',
      'old-secret-0123456789abcdef0123456789',
    ]);
    expect(keyRing(' single ')).toEqual(['single']);
  });
});

describe('secrets rotate without signing anyone out', () => {
  it('verifies access tokens signed with the previous key and signs with the current one', async () => {
    const old = await signAccessToken({ userId: 'u1', roles: [], market: 'IN' }, ring[1]!);
    const claims = await verifyAccessToken(old, ring);
    expect(claims.sub).toBe('u1');
    const current = await signAccessToken({ userId: 'u2', roles: [], market: 'IN' }, ring);
    await expect(verifyAccessToken(current, [ring[0]!])).resolves.toMatchObject({ sub: 'u2' });
    await expect(verifyAccessToken(current, [ring[1]!])).rejects.toThrow();
  });

  it('matches refresh tokens hashed under the previous key', () => {
    const token = 'r'.repeat(40);
    const oldHash = hashRefreshToken(token, ring[1]!);
    expect(refreshTokenMatches(oldHash, token, ring)).toBe(true);
    expect(refreshTokenMatches(oldHash, 'x'.repeat(40), ring)).toBe(false);
    expect(hashRefreshToken(token, ring)).toBe(hashRefreshToken(token, ring[0]!));
  });

  it('opens TOTP secrets sealed under the previous key and seals with the current one', () => {
    const sealedOld = sealSecret(Buffer.from('seed'), ring[1]!);
    expect(openSecret(sealedOld, ring).toString()).toBe('seed');
    const sealedNow = sealSecret(Buffer.from('seed'), ring);
    expect(openSecret(sealedNow, [ring[0]!]).toString()).toBe('seed');
    expect(() => openSecret(sealedNow, [ring[1]!])).toThrow();
  });
});
