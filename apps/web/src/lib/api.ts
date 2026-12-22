import type { ApiErrorBody } from '@kapda/catalog';

import { marketCode } from './market';

/** The browser talks to the public API URL; the server may use an internal one. */
const BROWSER_BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:4000';
const SERVER_BASE = process.env['API_URL'] ?? BROWSER_BASE;

export type QueryValue = string | number | boolean | readonly string[] | undefined;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody,
  ) {
    super(body.message);
    this.name = 'ApiError';
  }
}

export function apiBase(): string {
  return typeof window === 'undefined' ? SERVER_BASE : BROWSER_BASE;
}

/** Absolute API URL with an encoded query string; arrays repeat the key, undefined is skipped. */
export function apiUrl(path: string, query?: Record<string, QueryValue>): string {
  const url = new URL(path, apiBase());
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const v of value) url.searchParams.append(key, v);
    else url.searchParams.set(key, String(value));
  }
  return url.toString();
}

export interface ApiRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Record<string, QueryValue>;
  body?: unknown;
  /** Bearer token for signed-in calls. */
  token?: string;
  /** Extra request headers, e.g. Idempotency-Key. */
  headers?: Record<string, string>;
  /** Resolve to null instead of throwing on a 404. */
  nullOn404?: boolean;
  /** Send the refresh cookie (web auth routes). */
  credentials?: RequestCredentials;
  signal?: AbortSignal;
}

/**
 * One fetch wrapper for every API call: sets the market, speaks JSON and turns non-2xx answers
 * into ApiError so callers see the server's own error body.
 */
export async function apiFetch<T>(
  path: string,
  req: ApiRequest & { nullOn404: true },
): Promise<T | null>;
export async function apiFetch<T>(path: string, req?: ApiRequest): Promise<T>;
export async function apiFetch<T>(path: string, req: ApiRequest = {}): Promise<T | null> {
  const headers = new Headers({ Accept: 'application/json', 'X-Market': marketCode });
  if (req.body !== undefined) headers.set('Content-Type', 'application/json');
  if (req.token) headers.set('Authorization', `Bearer ${req.token}`);
  for (const [k, v] of Object.entries(req.headers ?? {})) headers.set(k, v);
  const init: RequestInit = {
    method: req.method ?? 'GET',
    headers,
    signal: req.signal ?? AbortSignal.timeout(8000),
  };
  if (req.body !== undefined) init.body = JSON.stringify(req.body);
  if (req.credentials) init.credentials = req.credentials;
  const res = await fetch(apiUrl(path, req.query), init);
  if (res.status === 204) return null as T;
  if (res.ok) return (await res.json()) as T;
  if (res.status === 404 && req.nullOn404) return null;
  const body = (await res.json().catch(() => ({
    statusCode: res.status,
    error: res.statusText,
    message: res.statusText,
  }))) as ApiErrorBody;
  throw new ApiError(res.status, body);
}
