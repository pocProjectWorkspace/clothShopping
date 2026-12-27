import { useSyncExternalStore } from 'react';

import { apiUrl } from './api';
import { createAuth } from './auth';
import type { Auth, SessionState } from './auth';
import { marketCode } from './market';
import { deviceSecureStore } from './secure';

/** The app's session, backed by the device's secure store and this build's API. */
export const auth: Auth = createAuth({
  secure: deviceSecureStore,
  fetch: (...args) => globalThis.fetch(...args),
  market: marketCode,
  baseUrl: apiUrl,
});

let restoring: Promise<unknown> | null = null;
function ensureRestored() {
  restoring ??= auth.restore().finally(() => {
    restoring = null;
  });
  return restoring;
}

/** Current session for components; triggers the one-time restore from the device on first use. */
export function useSession(): SessionState {
  const state = useSyncExternalStore(auth.subscribe, auth.getState, auth.getState);
  if (state.status === 'unknown') void ensureRestored();
  return state;
}
