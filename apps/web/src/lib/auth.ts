'use client';

import type { AuthSessionView } from '@kapda/catalog';
import { useEffect } from 'react';

import { useSessionStore } from '@/store/session';

import { apiFetch } from './api';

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
  await apiFetch<null>('/v1/auth/logout', { method: 'POST', body: {}, credentials: 'include' });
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
