import type { AuthSessionView, MarketCode, PublicUserView } from '@kapda/catalog';
import { ApiError, apiFetch } from './api';
import type { ApiRequest } from './api';
import type { SecureBackend } from './secure';

export type SessionStatus = 'unknown' | 'guest' | 'signed_in';

export interface SessionState {
  status: SessionStatus;
  /** Short-lived and in memory only. */
  accessToken: string | null;
  user: PublicUserView | null;
}

/** Where the refresh token lives on the device. */
export const REFRESH_KEY = 'kapda.refresh';

interface AuthDeps {
  secure: SecureBackend;
  fetch: typeof fetch;
  market: MarketCode;
  baseUrl: string;
}

const GUEST: SessionState = { status: 'guest', accessToken: null, user: null };

/**
 * Mobile sessions (T7.2, MOB-2): the API hands the refresh token back in the body, the app keeps
 * it in secure storage and presents it in the body to rotate or end the session. The access token
 * never touches storage. One instance serves the app; tests build their own with fakes.
 */
export function createAuth(deps: AuthDeps) {
  let state: SessionState = { status: 'unknown', accessToken: null, user: null };
  const listeners = new Set<() => void>();
  const call = <T>(path: string, req: ApiRequest = {}) => apiFetch<T>(path, req, deps);

  const set = (next: SessionState) => {
    state = next;
    for (const l of listeners) l();
  };

  const adopt = async (session: AuthSessionView) => {
    if (session.refreshToken) await deps.secure.set(REFRESH_KEY, session.refreshToken);
    set({ status: 'signed_in', accessToken: session.accessToken, user: session.user });
  };

  const forget = async () => {
    await deps.secure.remove(REFRESH_KEY);
    set(GUEST);
  };

  /** Presents the stored refresh token; a rejection means the device is signed out. */
  const refresh = async (): Promise<boolean> => {
    const stored = await deps.secure.get(REFRESH_KEY);
    if (!stored) {
      set(GUEST);
      return false;
    }
    try {
      await adopt(
        await call<AuthSessionView>('/v1/auth/refresh', {
          method: 'POST',
          body: { refreshToken: stored },
        }),
      );
      return true;
    } catch {
      await forget();
      return false;
    }
  };

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    requestOtp: (phone: string) => call('/v1/auth/otp', { method: 'POST', body: { phone } }),

    async verifyOtp(phone: string, code: string): Promise<AuthSessionView> {
      const session = await call<AuthSessionView>('/v1/auth/verify', {
        method: 'POST',
        body: { phone, code, client: 'mobile' },
      });
      await adopt(session);
      return session;
    },

    /** Called once at start: a stored refresh token becomes a session, nothing means a guest. */
    restore: refresh,

    /** A signed-in call. On a 401 it refreshes once and retries; if that fails the session is over. */
    async authedFetch<T>(path: string, req: Omit<ApiRequest, 'token'> = {}): Promise<T> {
      const token = state.accessToken;
      if (!token) throw new ApiError(401, { message: 'Sign in' });
      try {
        return await call<T>(path, { ...req, token });
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 401) throw err;
        if (!(await refresh())) throw err;
        return call<T>(path, state.accessToken ? { ...req, token: state.accessToken } : req);
      }
    },

    /** Ends the session on the API and clears the device, whatever the API says. */
    async logout(): Promise<void> {
      const stored = await deps.secure.get(REFRESH_KEY);
      try {
        if (stored)
          await call('/v1/auth/logout', { method: 'POST', body: { refreshToken: stored } });
      } finally {
        await forget();
      }
    },
  };
}

export type Auth = ReturnType<typeof createAuth>;
