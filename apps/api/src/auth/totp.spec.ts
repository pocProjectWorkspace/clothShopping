import { describe, expect, it } from 'vitest';

import {
  base32Decode,
  base32Encode,
  generateTotpSecret,
  otpauthUrl,
  totp,
  verifyTotp,
} from './totp';

// RFC 6238 appendix B, HMAC-SHA1, secret "12345678901234567890"; 6 digits are the last 6 of the vectors.
const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');
const vectors: [number, string][] = [
  [59, '287082'],
  [1111111109, '081804'],
  [1111111111, '050471'],
  [1234567890, '005924'],
  [2000000000, '279037'],
  [20000000000, '353130'],
];

describe('totp', () => {
  it('matches the RFC 6238 test vectors', () => {
    for (const [seconds, code] of vectors) expect(totp(RFC_SECRET, seconds)).toBe(code);
  });

  it('accepts the current step and one step either side, nothing further', () => {
    const now = 1111111111;
    expect(verifyTotp(RFC_SECRET, totp(RFC_SECRET, now), now)).toBe(true);
    expect(verifyTotp(RFC_SECRET, totp(RFC_SECRET, now - 30), now)).toBe(true);
    expect(verifyTotp(RFC_SECRET, totp(RFC_SECRET, now + 30), now)).toBe(true);
    expect(verifyTotp(RFC_SECRET, totp(RFC_SECRET, now - 60), now)).toBe(false);
    expect(verifyTotp(RFC_SECRET, '000000', now)).toBe(totp(RFC_SECRET, now) === '000000');
    expect(verifyTotp(RFC_SECRET, '12345', now)).toBe(false);
  });

  it('round-trips base32 and builds an otpauth URL authenticator apps accept', () => {
    const secret = generateTotpSecret();
    expect(secret).toHaveLength(20);
    const encoded = base32Encode(secret);
    expect(encoded).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(encoded)).toEqual(secret);
    expect(otpauthUrl(encoded, '+919876543210', 'kapda')).toBe(
      `otpauth://totp/kapda:%2B919876543210?secret=${encoded}&issuer=kapda&algorithm=SHA1&digits=6&period=30`,
    );
  });
});
