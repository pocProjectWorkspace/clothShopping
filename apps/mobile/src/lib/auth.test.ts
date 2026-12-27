import { describe, expect, it } from 'vitest';

import { createAuth } from './auth';
import type { SecureBackend } from './secure';

function memoryBackend(
  initial: Record<string, string> = {},
): SecureBackend & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    async get(key) {
      return data[key] ?? null;
    },
    async set(key, value) {
      data[key] = value;
    },
    async remove(key) {
      delete data[key];
    },
  };
}

const session = (n: number) => ({
  tokenType: 'Bearer' as const,
  accessToken: `access-${n}`,
  expiresInSeconds: 900,
  refreshToken: `refresh-${n}`,
  user: { id: 'u1', phone: '+911234567890', name: null, email: null, roles: [], createdAt: '' },
});

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
  });

describe('mobile auth', () => {
  it('verifying a code keeps the access token in memory and the refresh token in secure storage', async () => {
    const backend = memoryBackend();
    const calls: { url: string; body: unknown }[] = [];
    const auth = createAuth({
      secure: backend,
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, body: JSON.parse(String(init.body)) });
        return json(200, session(1));
      }) as typeof fetch,
      market: 'IN',
      baseUrl: 'http://api',
    });
    await auth.verifyOtp('+911234567890', '123456');
    expect(calls[0]!.url).toBe('http://api/v1/auth/verify');
    expect(calls[0]!.body).toEqual({ phone: '+911234567890', code: '123456', client: 'mobile' });
    expect(auth.getState()).toMatchObject({ status: 'signed_in', accessToken: 'access-1' });
    expect(backend.data['kapda.refresh']).toBe('refresh-1');
  });

  it('restores a session from the stored refresh token, rotating it in the body', async () => {
    const backend = memoryBackend({ 'kapda.refresh': 'refresh-1' });
    const bodies: unknown[] = [];
    const auth = createAuth({
      secure: backend,
      fetch: (async (_url: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)));
        return json(200, session(2));
      }) as typeof fetch,
      market: 'IN',
      baseUrl: 'http://api',
    });
    await auth.restore();
    expect(bodies[0]).toEqual({ refreshToken: 'refresh-1' });
    expect(auth.getState().status).toBe('signed_in');
    expect(backend.data['kapda.refresh']).toBe('refresh-2');
  });

  it('is a guest when nothing is stored, and when the stored token is rejected', async () => {
    const empty = createAuth({
      secure: memoryBackend(),
      fetch: (async () => json(500, {})) as typeof fetch,
      market: 'IN',
      baseUrl: 'http://api',
    });
    await empty.restore();
    expect(empty.getState().status).toBe('guest');

    const backend = memoryBackend({ 'kapda.refresh': 'stale' });
    const rejected = createAuth({
      secure: backend,
      fetch: (async () => json(401, { message: 'Unauthorized' })) as typeof fetch,
      market: 'IN',
      baseUrl: 'http://api',
    });
    await rejected.restore();
    expect(rejected.getState().status).toBe('guest');
    expect(backend.data['kapda.refresh']).toBeUndefined();
  });

  it('retries a signed-in call once after a 401 by refreshing, and signs out if that fails too', async () => {
    const backend = memoryBackend();
    let step = 0;
    const auth = createAuth({
      secure: backend,
      fetch: (async (url: string) => {
        step += 1;
        if (url.endsWith('/v1/auth/verify')) return json(200, session(1));
        if (url.endsWith('/v1/auth/refresh')) return json(200, session(2));
        // /v1/me: first with the stale token fails, the retry with the fresh one succeeds.
        return step === 2 ? json(401, { message: 'expired' }) : json(200, { id: 'u1' });
      }) as typeof fetch,
      market: 'IN',
      baseUrl: 'http://api',
    });
    await auth.verifyOtp('+911234567890', '123456');
    const me = await auth.authedFetch<{ id: string }>('/v1/me');
    expect(me).toEqual({ id: 'u1' });
    expect(auth.getState().accessToken).toBe('access-2');

    const dead = createAuth({
      secure: memoryBackend({ 'kapda.refresh': 'r' }),
      fetch: (async () => json(401, {})) as typeof fetch,
      market: 'IN',
      baseUrl: 'http://api',
    });
    await dead.restore();
    await expect(dead.authedFetch('/v1/me')).rejects.toMatchObject({ status: 401 });
    expect(dead.getState().status).toBe('guest');
  });

  it('signing out tells the API, clears the device and notifies listeners', async () => {
    const backend = memoryBackend();
    const bodies: { url: string; body: unknown }[] = [];
    const auth = createAuth({
      secure: backend,
      fetch: (async (url: string, init: RequestInit) => {
        bodies.push({ url, body: init.body ? JSON.parse(String(init.body)) : null });
        return url.endsWith('/verify') ? json(200, session(1)) : json(204, undefined);
      }) as typeof fetch,
      market: 'IN',
      baseUrl: 'http://api',
    });
    const seen: string[] = [];
    auth.subscribe(() => seen.push(auth.getState().status));
    await auth.verifyOtp('+911234567890', '123456');
    await auth.logout();
    expect(bodies[1]).toEqual({
      url: 'http://api/v1/auth/logout',
      body: { refreshToken: 'refresh-1' },
    });
    expect(backend.data['kapda.refresh']).toBeUndefined();
    expect(seen).toEqual(['signed_in', 'guest']);
  });
});
