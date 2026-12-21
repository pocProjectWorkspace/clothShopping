'use client';

import type { AuthSessionView } from '@kapda/catalog';
import { useEffect } from 'react';

import { useAccountCartStore } from '@/store/account-cart';
import { useSessionStore } from '@/store/session';

import { ApiError, apiFetch } from './api';
import type { ApiRequest } from './api';

/** Web sessions: the API sets the refresh cookie, so these calls always send credentials. */

export function requestOtp(phone: string): Promise<unknown> {
  return apiFetch('/v1/auth/otp', { method: 'POST', body: { phone } });
}

export function verifyOtp(phone: string, code: string): Promise<AuthSessionView> {
  return apiFetch<AuthSessionView>('/v1/auth/verify', {
    method: 'POST',
    body: { phone, code, client: 'web' },
    credentials: 'include',
  });
}

export function refreshSession(): Promise<AuthSessionView> {
  return apiFetch<AuthSessionView>('/v1/auth/refresh', {
    method: 'POST',
    body: {},
    credentials: 'include',
  });
}

export async function logout(): Promise<void> {
  try {
    await apiFetch<null>('/v1/auth/logout', { method: 'POST', body: {}, credentials: 'include' });
  } finally {
    // Whatever the API said, nothing of the account stays on this device.
    useAccountCartStore.getState().reset();
    useSessionStore.getState().signOut();
  }
}

/**
 * A signed-in API call. Sends the in-memory access token; on a 401 it refreshes once from the
 * cookie and retries, and if that fails too the session is over.
 */
export async function authedFetch<T>(
  path: string,
  req: Omit<ApiRequest, 'token'> = {},
): Promise<T> {
  const token = useSessionStore.getState().accessToken;
  if (!token)
    throw new ApiError(401, { statusCode: 401, error: 'Unauthorized', message: 'Sign in' });
  try {
    return await apiFetch<T>(path, { ...req, token });
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err;
    let session: AuthSessionView;
    try {
      session = await refreshSession();
    } catch {
      useAccountCartStore.getState().reset();
      useSessionStore.getState().markGuest();
      throw err;
    }
    useSessionStore.getState().signIn(session);
    return apiFetch<T>(path, { ...req, token: session.accessToken });
  }
}

let restoring: Promise<void> | null = null;

/**
 * Current session. On first use it tries one silent refresh from the cookie, so a shopper who
 * reloads the page stays signed in without the access token ever touching storage.
 */
export function useSession() {
  const state = useSessionStore();
  useEffect(() => {
    if (state.status !== 'unknown') return;
    restoring ??= refreshSession()
      .then((session) => useSessionStore.getState().signIn(session))
      .catch(() => useSessionStore.getState().markGuest())
      .finally(() => {
        restoring = null;
      });
  }, [state.status]);
  return state;
}
