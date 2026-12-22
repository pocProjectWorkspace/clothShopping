'use client';

import type { AuthSessionView, PublicUserView } from '@kapda/catalog';
import { create } from 'zustand';

export type SessionStatus = 'unknown' | 'guest' | 'signed_in';
/** What the API said when asked for the staff profile. */
export type StaffState = 'unchecked' | 'ok' | 'enrol' | 'verify' | 'not_staff';

interface SessionState {
  status: SessionStatus;
  /** Short-lived; in memory only. The refresh token is an httpOnly cookie the API owns. */
  accessToken: string | null;
  user: PublicUserView | null;
  staffState: StaffState;
  signIn: (session: AuthSessionView) => void;
  signOut: () => void;
  markGuest: () => void;
  setStaffState: (state: StaffState) => void;
}

export const useSessionStore = create<SessionState>()((set) => ({
  status: 'unknown',
  accessToken: null,
  user: null,
  staffState: 'unchecked',
  signIn: (session) =>
    set({
      status: 'signed_in',
      accessToken: session.accessToken,
      user: session.user,
      staffState: 'unchecked',
    }),
  signOut: () => set({ status: 'guest', accessToken: null, user: null, staffState: 'unchecked' }),
  markGuest: () => set({ status: 'guest', accessToken: null, user: null, staffState: 'unchecked' }),
  setStaffState: (staffState) => set({ staffState }),
}));
