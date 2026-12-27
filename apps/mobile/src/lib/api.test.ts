import { describe, expect, it } from 'vitest';

import { ApiError, apiFetch, apiHeaders } from './api';

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
  });

describe('apiHeaders', () => {
  it('always names the market and asks for JSON', () => {
    expect(apiHeaders('AE', {})).toEqual({ Accept: 'application/json', 'X-Market': 'AE' });
  });

  it('adds the content type with a body and the bearer token when signed in', () => {
    expect(apiHeaders('IN', { body: { a: 1 }, token: 'tok' })).toEqual({
      Accept: 'application/json',
      'X-Market': 'IN',
      'Content-Type': 'application/json',
      Authorization: 'Bearer tok',
    });
  });
});

describe('apiFetch', () => {
  it('calls the versioned path on the API host with the market header and parses JSON', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchStub = async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return json(200, { items: [1] });
    };
    const result = await apiFetch<{ items: number[] }>(
      '/v1/products',
      {},
      { fetch: fetchStub as typeof fetch, market: 'AE', baseUrl: 'https://api.example.test/' },
    );
    expect(result).toEqual({ items: [1] });
    expect(calls[0]!.url).toBe('https://api.example.test/v1/products');
    expect(new Headers(calls[0]!.init.headers).get('X-Market')).toBe('AE');
    expect(calls[0]!.init.method).toBe('GET');
  });

  it('serialises the body and surfaces API errors with their status and body', async () => {
    const fetchStub = async (_url: string, init: RequestInit) => {
      expect(init.body).toBe(JSON.stringify({ phone: '+91' }));
      return json(400, { message: 'Validation failed', issues: [] });
    };
    await expect(
      apiFetch(
        '/v1/auth/otp',
        { method: 'POST', body: { phone: '+91' } },
        {
          fetch: fetchStub as typeof fetch,
          market: 'IN',
          baseUrl: 'http://localhost:4000',
        },
      ),
    ).rejects.toMatchObject({ status: 400, body: { message: 'Validation failed' } });
  });

  it('returns null for an empty answer', async () => {
    const fetchStub = async () => json(204, undefined);
    const result = await apiFetch(
      '/v1/auth/logout',
      { method: 'POST' },
      {
        fetch: fetchStub as typeof fetch,
        market: 'IN',
        baseUrl: 'http://localhost:4000',
      },
    );
    expect(result).toBeNull();
    expect(new ApiError(401, {}).message).toContain('401');
  });
});
