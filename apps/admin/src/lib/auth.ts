'use client';

import type { AuthSessionView } from '@kapda/catalog';
import { useEffect } from 'react';

import { useSessionStore } from '@/store/session';
import type { StaffState } from '@/store/session';

import { ApiError, apiFetch } from './api';
import type { ApiRequest } from './api';

export const requestOtp = (phone: string) =>
  apiFetch<unknown>('/v1/auth/otp', { method: 'POST', body: { phone } });

export const verifyOtp = (phone: string, code: string) =>
  apiFetch<AuthSessionView>('/v1/auth/verify', {
    method: 'POST',
    body: { phone, code, client: 'web' },
    credentials: 'include',
  });

export const refreshSession = () =>
  apiFetch<AuthSessionView>('/v1/auth/refresh', {
    method: 'POST',
    body: {},
    credentials: 'include',
  });

export async function logout(): Promise<void> {
  try {
    await apiFetch<null>('/v1/auth/logout', { method: 'POST', body: {}, credentials: 'include' });
  } finally {
    useSessionStore.getState().signOut();
  }
}

/** A signed-in call: sends the access token, refreshes once on a 401, then gives up. */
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
      useSessionStore.getState().markGuest();
      throw err;
    }
    useSessionStore.getState().signIn(session);
    return apiFetch<T>(path, { ...req, token: session.accessToken });
  }
}

/**
 * Asks the API for the staff profile. The answer says whether this session may use the console,
 * must first set up 2-step verification, or must verify with the authenticator app.
 */
export async function probeStaff(): Promise<StaffState> {
  try {
    await authedFetch<{ id: string; roles: string[] }>('/v1/admin/me');
    return 'ok';
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) {
      if (err.code === 'totp_enrolment_required') return 'enrol';
      if (err.code === 'totp_required') return 'verify';
      return 'not_staff';
    }
    throw err;
  }
}

/** Staff 2-step verification. `verify` answers with a stepped-up session. */
export const totp = {
  enrol: () =>
    authedFetch<{ secret: string; otpauthUrl: string }>('/v1/auth/totp/enrol', {
      method: 'POST',
      body: {},
    }),
  confirm: (code: string) =>
    authedFetch<null>('/v1/auth/totp/confirm', { method: 'POST', body: { code } }),
  verify: (code: string) =>
    authedFetch<AuthSessionView>('/v1/auth/totp/verify', {
      method: 'POST',
      body: { code },
      credentials: 'include',
    }),
};

let restoring: Promise<void> | null = null;

/** Current session; on first use tries one silent refresh from the cookie. */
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
