'use client';

import { privacyPolicyVersion } from '@kapda/catalog';
import type { ConsentPurpose } from '@kapda/catalog';

import { authedFetch } from './auth';
import { CONSENT_COOKIE, parseConsentCookie, serialiseConsentCookie } from './consent.logic';
import type { ConsentChoice } from './consent.logic';
import { marketCode } from './market';

export interface ConsentItem {
  purpose: ConsentPurpose;
  granted: boolean;
  policyVersion: string | null;
  changedAt: string | null;
}

const ONE_YEAR = 365 * 24 * 3600;

export function readConsentChoice(): ConsentChoice | null {
  if (typeof document === 'undefined') return null;
  return parseConsentCookie(document.cookie);
}

/** Remembers the cookie choice on this device for a year. */
export function saveConsentChoice(analytics: boolean): ConsentChoice {
  const choice = { analytics, version: privacyPolicyVersion(marketCode) };
  document.cookie = `${CONSENT_COOKIE}=${serialiseConsentCookie(choice)}; Max-Age=${ONE_YEAR}; Path=/; SameSite=Lax`;
  return choice;
}

export const fetchConsents = () => authedFetch<{ items: ConsentItem[] }>('/v1/me/consents');

export const setConsent = (purpose: ConsentPurpose, granted: boolean) =>
  authedFetch<{ items: ConsentItem[] }>('/v1/me/consents', {
    method: 'PUT',
    body: { purpose, granted },
  });

/** Fetches the shopper's data export and hands it to the browser as a download. */
export async function downloadMyData(): Promise<void> {
  const data = await authedFetch<Record<string, unknown>>('/v1/me/data-export', {
    method: 'POST',
    body: {},
  });
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kapda-data-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const deleteMyAccount = () => authedFetch<null>('/v1/me', { method: 'DELETE' });
