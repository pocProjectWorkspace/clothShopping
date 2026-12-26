import type { ApiErrorBody } from '@kapda/catalog';

import { marketCode } from './market';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody,
  ) {
    super(body.message);
    this.name = 'ApiError';
  }
  /** Machine-readable reason some answers carry (`reason`), e.g. `totp_required`. */
  get code(): string | null {
    return typeof this.body['reason'] === 'string' ? this.body['reason'] : null;
  }
}

export interface ApiRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /** A non-JSON body, e.g. a CSV sheet; sent as-is with this content type. */
  raw?: { contentType: string; body: BodyInit };
  /** Read the answer as text (a CSV download) or a blob (a PDF) instead of JSON. */
  accept?: 'json' | 'text' | 'blob';
  token?: string;
  credentials?: RequestCredentials;
}

/** One fetch wrapper: sets the market, speaks JSON, turns non-2xx answers into ApiError. */
export async function apiFetch<T>(path: string, req: ApiRequest = {}): Promise<T> {
  const url = new URL(path, BASE);
  for (const [k, v] of Object.entries(req.query ?? {})) {
    if (v !== undefined) url.searchParams.set(k, String(v));
  }
  const headers = new Headers({
    Accept:
      req.accept === 'text'
        ? 'text/csv, text/plain'
        : req.accept === 'blob'
          ? 'application/pdf, application/octet-stream'
          : 'application/json',
    'X-Market': marketCode,
  });
  if (req.body !== undefined) headers.set('Content-Type', 'application/json');
  if (req.raw) headers.set('Content-Type', req.raw.contentType);
  if (req.token) headers.set('Authorization', `Bearer ${req.token}`);
  const init: RequestInit = {
    method: req.method ?? 'GET',
    headers,
    signal: AbortSignal.timeout(10_000),
  };
  if (req.body !== undefined) init.body = JSON.stringify(req.body);
  if (req.raw) init.body = req.raw.body;
  if (req.credentials) init.credentials = req.credentials;
  const res = await fetch(url, init);
  if (res.status === 204) return null as T;
  if (res.ok) {
    if (req.accept === 'text') return (await res.text()) as T;
    if (req.accept === 'blob') return (await res.blob()) as T;
    return (await res.json()) as T;
  }
  const body = (await res.json().catch(() => ({
    statusCode: res.status,
    error: res.statusText,
    message: res.statusText,
  }))) as ApiErrorBody;
  throw new ApiError(res.status, body);
}
