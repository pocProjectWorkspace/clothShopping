'use client';

import type { AuthSessionView, PublicUserView } from '@kapda/catalog';
import { create } from 'zustand';

export type SessionStatus = 'unknown' | 'guest' | 'signed_in';

interface SessionState {
  status: SessionStatus;
  /** Short-lived; lives only in memory. The refresh token is an httpOnly cookie the API owns. */
  accessToken: string | null;
  user: PublicUserView | null;
  signIn: (session: AuthSessionView) => void;
  signOut: () => void;
  markGuest: () => void;
}

export const useSessionStore = create<SessionState>()((set) => ({
  status: 'unknown',
  accessToken: null,
  user: null,
  signIn: (session) =>
    set({ status: 'signed_in', accessToken: session.accessToken, user: session.user }),
  signOut: () => set({ status: 'guest', accessToken: null, user: null }),
  markGuest: () => set({ status: 'guest', accessToken: null, user: null }),
}));
