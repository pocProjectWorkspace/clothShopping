import { describe, expect, it } from 'vitest';

import { CONSENT_COOKIE, parseConsentCookie, serialiseConsentCookie } from './consent.logic';

describe('consent cookie', () => {
  it('round-trips the analytics choice and the policy version it was made under', () => {
    const value = serialiseConsentCookie({ analytics: true, version: '2026-12-27' });
    expect(parseConsentCookie(`theme=light; ${CONSENT_COOKIE}=${value}; other=1`)).toEqual({
      analytics: true,
      version: '2026-12-27',
    });
    expect(
      parseConsentCookie(
        `${CONSENT_COOKIE}=${serialiseConsentCookie({ analytics: false, version: 'v' })}`,
      ),
    ).toEqual({ analytics: false, version: 'v' });
  });

  it('treats a missing or malformed cookie as no choice yet', () => {
    expect(parseConsentCookie('')).toBeNull();
    expect(parseConsentCookie('kapda_consent=garbage')).toBeNull();
    expect(parseConsentCookie(`${CONSENT_COOKIE}=a%3D1`)).toBeNull();
  });
});
