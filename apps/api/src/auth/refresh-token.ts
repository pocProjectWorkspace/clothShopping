import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

import { currentKey, keyRing } from './key-ring';
import type { KeyRing } from './key-ring';

export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 3600;
export const REFRESH_COOKIE = 'kapda_rt';
/** The cookie is only ever sent to the auth routes. */
export const REFRESH_COOKIE_PATH = '/v1/auth';

/** 256 bits of randomness, base64url. The client keeps this; the server keeps only a keyed hash. */
export function newRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string, secret: string | KeyRing): string {
  return createHmac('sha256', currentKey(secret)).update(token).digest('hex');
}

/** Every hash a presented token could have been stored under, current key first. */
export function refreshTokenHashes(token: string, secret: string | KeyRing): string[] {
  return keyRing(secret).map((key) => createHmac('sha256', key).update(token).digest('hex'));
}

/** True when the stored hash was made from this token under any key of the ring. */
export function refreshTokenMatches(
  storedHash: string,
  token: string,
  secret: string | KeyRing,
): boolean {
  const stored = Buffer.from(storedHash, 'hex');
  return refreshTokenHashes(token, secret).some((hash) => {
    const candidate = Buffer.from(hash, 'hex');
    return candidate.length === stored.length && timingSafeEqual(candidate, stored);
  });
}
