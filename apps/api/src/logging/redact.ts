/**
 * Keys whose values are personal data or secrets and must never reach a log line.
 * Matching is case-insensitive on the key name, at any depth.
 */
const PII_KEYS = new Set(
  [
    'phone',
    'phoneNumber',
    'mobile',
    'email',
    'name',
    'firstName',
    'lastName',
    'fullName',
    'address',
    'addressLine1',
    'addressLine2',
    'line1',
    'line2',
    'street',
    'pincode',
    'postcode',
    'postalCode',
    'gstin',
    'trn',
    'otp',
    'code',
    'password',
    'token',
    'accessToken',
    'refreshToken',
    'authorization',
    'cookie',
    'setCookie',
    'set-cookie',
    'secret',
    'apiKey',
    'card',
    'cardNumber',
    'cvv',
    'upi',
    'iban',
  ].map((k) => k.toLowerCase()),
);

export const REDACTED = '[Redacted]';

const MAX_DEPTH = 12;

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

/**
 * Returns a copy of `value` with every PII key replaced by `[Redacted]`, at any depth.
 * Only plain objects and arrays are walked; class instances (errors, dates, sockets, the raw
 * request) are left for their own pino serializers.
 */
export function redactPii<T>(value: T, depth = 0): T {
  if (value === null || typeof value !== 'object' || depth > MAX_DEPTH) return value;
  if (Array.isArray(value)) return value.map((v) => redactPii(v, depth + 1)) as T;
  if (!isPlainObject(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    out[key] = PII_KEYS.has(key.toLowerCase()) ? REDACTED : redactPii(v, depth + 1);
  }
  return out as T;
}
