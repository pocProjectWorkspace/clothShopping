import type { MarketCode } from '@kapda/catalog';
import jwt from 'jsonwebtoken';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export type Amr = 'otp' | 'totp';

export interface AccessClaims {
  sub: string;
  roles: string[];
  market: MarketCode;
  /** Authentication methods used in this session: ['otp'] or ['otp', 'totp'] after step-up. */
  amr: Amr[];
  /** Session (refresh token family) id. */
  sid: string;
  iat: number;
  exp: number;
}

/** Short-lived HS256 access token. Roles are a hint for the client; guards re-read them when it matters. */
export function signAccessToken(
  input: { userId: string; roles: string[]; market: MarketCode; amr?: Amr[]; sid?: string },
  secret: string,
  now: Date = new Date(),
): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return new Promise((resolve, reject) => {
    jwt.sign(
      {
        sub: input.userId,
        roles: input.roles,
        market: input.market,
        amr: input.amr ?? ['otp'],
        sid: input.sid ?? '',
        iat,
        exp: iat + ACCESS_TOKEN_TTL_SECONDS,
      },
      secret,
      { algorithm: 'HS256' },
      (err, token) => (err || !token ? reject(err ?? new Error('sign failed')) : resolve(token)),
    );
  });
}

export function verifyAccessToken(
  token: string,
  secret: string,
  now: Date = new Date(),
): Promise<AccessClaims> {
  return new Promise((resolve, reject) => {
    jwt.verify(
      token,
      secret,
      { algorithms: ['HS256'], clockTimestamp: Math.floor(now.getTime() / 1000) },
      (err, decoded) => {
        if (err || !decoded || typeof decoded === 'string') {
          return reject(err ?? new Error('invalid token'));
        }
        const c = decoded as Partial<AccessClaims>;
        if (
          typeof c.sub !== 'string' ||
          !Array.isArray(c.roles) ||
          typeof c.market !== 'string' ||
          !Array.isArray(c.amr) ||
          typeof c.sid !== 'string'
        ) {
          return reject(new Error('invalid token claims'));
        }
        resolve(c as AccessClaims);
      },
    );
  });
}
