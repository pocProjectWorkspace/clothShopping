import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, apiFetch, apiUrl } from './api';

describe('apiUrl', () => {
  it('joins the base and path and encodes query values, repeating arrays and skipping undefined', () => {
    const url = apiUrl('/v1/products', {
      q: 'kurta set',
      size: ['M', 'L'],
      page: 2,
      sort: undefined,
    });
    expect(url).toBe('http://localhost:4000/v1/products?q=kurta+set&size=M&size=L&page=2');
    expect(apiUrl('/v1/health')).toBe('http://localhost:4000/v1/health');
  });
});

describe('apiFetch', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the market header, parses JSON and returns the body', async () => {
    const fetchMock = vi.fn(async () => Response.json({ items: [1] }));
    vi.stubGlobal('fetch', fetchMock);
    const body = await apiFetch<{ items: number[] }>('/v1/categories');
    expect(body).toEqual({ items: [1] });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:4000/v1/categories');
    expect(new Headers(init.headers).get('X-Market')).toBe('IN');
    expect(new Headers(init.headers).get('Accept')).toBe('application/json');
  });

  it('posts JSON bodies', async () => {
    const fetchMock = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    await apiFetch('/v1/cart/price', { method: 'POST', body: { items: [] } });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"items":[]}');
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
  });

  it('throws an ApiError carrying the status and the error body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          { statusCode: 422, error: 'Unprocessable Entity', message: 'x', unavailable: ['v1'] },
          { status: 422 },
        ),
      ),
    );
    const err = (await apiFetch('/v1/cart/price', { method: 'POST', body: {} }).catch(
      (e: unknown) => e,
    )) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(422);
    expect(err.body.unavailable).toEqual(['v1']);
  });

  it('returns null for a 404 when asked to', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ statusCode: 404, error: 'Not Found', message: 'x' }, { status: 404 }),
      ),
    );
    expect(await apiFetch('/v1/products/nope', { nullOn404: true })).toBeNull();
  });
});
