import { createHmac, randomInt } from 'node:crypto';

export const OTP_LENGTH = 6;

/** A uniformly random six-digit code from the CSPRNG. */
export function generateCode(): string {
  return String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, '0');
}

/** HMAC-SHA256 over code and phone with a server secret: the code is never stored in clear. */
export function hashCode(code: string, phone: string, secret: string): string {
  return createHmac('sha256', secret).update(`${phone}:${code}`).digest('hex');
}
