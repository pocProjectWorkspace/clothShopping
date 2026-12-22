import { timingSafeEqual } from 'node:crypto';

/** What a partner's callback gives us: the exact bytes and the headers, nothing parsed. */
export interface WebhookRequest {
  rawBody: Buffer;
  headers: Record<string, string | string[] | undefined>;
}

export class WebhookSignatureError extends Error {
  constructor(message = 'Webhook signature did not verify') {
    super(message);
    this.name = 'WebhookSignatureError';
  }
}

export function headerValue(headers: WebhookRequest['headers'], name: string): string | undefined {
  const value = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

/** Constant-time comparison of two hex digests; false when either is missing or malformed. */
export function digestsMatch(expected: string, given: string | undefined): boolean {
  if (!given) return false;
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(given, 'hex');
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

/** Constant-time comparison of two shared-secret strings. */
export function secretsMatch(expected: string, given: string | undefined): boolean {
  if (!given) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(given, 'utf8');
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

/** Parses the body once the signature has verified; a body that is not JSON is refused like a bad signature. */
export function parseJsonBody(raw: Buffer): unknown {
  try {
    return JSON.parse(raw.toString('utf8')) as unknown;
  } catch {
    throw new WebhookSignatureError('Webhook body is not JSON');
  }
}
