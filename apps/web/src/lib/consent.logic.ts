export const CONSENT_COOKIE = 'kapda_consent';

export interface ConsentChoice {
  analytics: boolean;
  /** Privacy policy version the choice was made under. */
  version: string;
}

/** `a=1;v=<version>`: the only thing the cookie says is the analytics choice. */
export function serialiseConsentCookie(choice: ConsentChoice): string {
  return encodeURIComponent(`a=${choice.analytics ? 1 : 0};v=${choice.version}`);
}

export function parseConsentCookie(cookieHeader: string): ConsentChoice | null {
  const part = cookieHeader
    .split(';')
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${CONSENT_COOKIE}=`));
  if (!part) return null;
  const raw = decodeURIComponent(part.slice(CONSENT_COOKIE.length + 1));
  const m = /^a=([01]);v=(.+)$/.exec(raw);
  if (!m) return null;
  return { analytics: m[1] === '1', version: m[2]! };
}
