import { createHmac, randomBytes } from 'node:crypto';

export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 3600;
export const REFRESH_COOKIE = 'kapda_rt';
/** The cookie is only ever sent to the auth routes. */
export const REFRESH_COOKIE_PATH = '/v1/auth';

/** 256 bits of randomness, base64url. The client keeps this; the server keeps only a keyed hash. */
export function newRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string, secret: string): string {
  return createHmac('sha256', secret).update(token).digest('hex');
}
