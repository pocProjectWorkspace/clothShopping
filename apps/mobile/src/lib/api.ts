import type { MarketCode } from '@kapda/catalog';

import { marketCode } from './market';

/** The API host for this build. */
export const apiUrl = (process.env['EXPO_PUBLIC_API_URL'] ?? 'http://localhost:4000').replace(
  /\/$/,
  '',
);

export interface ApiRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Access token of a signed-in shopper; mobile sends tokens in headers and bodies, never cookies. */
  token?: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`API answered ${status}`);
    this.name = 'ApiError';
  }
}

interface ApiDeps {
  fetch: typeof fetch;
  market: MarketCode;
  baseUrl: string;
}

/** Every request names its market: the API resolves the market from `X-Market` on mobile. */
export function apiHeaders(market: MarketCode, req: ApiRequest): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Market': market };
  if (req.body !== undefined) headers['Content-Type'] = 'application/json';
  if (req.token) headers['Authorization'] = `Bearer ${req.token}`;
  return headers;
}

/** Calls the API and returns the parsed JSON body, or null when the answer has none. */
export async function apiFetch<T>(
  path: string,
  req: ApiRequest = {},
  deps: ApiDeps = { fetch: globalThis.fetch, market: marketCode, baseUrl: apiUrl },
): Promise<T> {
  const res = await deps.fetch(`${deps.baseUrl.replace(/\/$/, '')}${path}`, {
    method: req.method ?? 'GET',
    headers: apiHeaders(deps.market, req),
    ...(req.body !== undefined ? { body: JSON.stringify(req.body) } : {}),
  });
  const text = await res.text();
  const body: unknown = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}
