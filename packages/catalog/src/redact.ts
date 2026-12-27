/**
 * Keys whose values are personal data or secrets and must never reach a log line or an error
 * report. Matching is case-insensitive on the key name, at any depth.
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
 * request) are left alone for their own serializers.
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

/** The parts of a Sentry-style error event that can carry personal data. */
interface ErrorEventLike {
  request?: {
    url?: string;
    method?: string;
    headers?: unknown;
    cookies?: unknown;
    data?: unknown;
    query_string?: unknown;
    env?: unknown;
  };
  user?: { id?: unknown };
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  breadcrumbs?: { data?: Record<string, unknown> }[];
}

const stripQuery = (url: unknown) => (typeof url === 'string' ? url.split('?')[0] : undefined);

/**
 * Scrubs an error event before it leaves the process: request bodies, headers, cookies and
 * query strings go, the user keeps only an id, and every other attached object passes
 * `redactPii`. Used as Sentry's `beforeSend` in the API, web and admin apps (T6.6a).
 */
export function scrubErrorEvent<T extends object>(event: T): T {
  const out: ErrorEventLike = { ...(event as ErrorEventLike) };
  if (out.request) {
    const request: ErrorEventLike['request'] = {};
    const url = stripQuery(out.request.url);
    if (url !== undefined) request.url = url;
    if (out.request.method !== undefined) request.method = out.request.method;
    out.request = request;
  }
  if (out.user) out.user = out.user.id === undefined ? {} : { id: out.user.id };
  if (out.extra) out.extra = redactPii(out.extra);
  if (out.contexts) out.contexts = redactPii(out.contexts);
  if (out.breadcrumbs) {
    out.breadcrumbs = out.breadcrumbs.map((crumb) => {
      if (!crumb.data) return crumb;
      const data = redactPii(crumb.data);
      const url = stripQuery(data['url']);
      return { ...crumb, data: url === undefined ? data : { ...data, url } };
    });
  }
  return out as T;
}
