'use client';

import { t } from '@kapda/catalog';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { readConsentChoice, saveConsentChoice, setConsent } from '@/lib/consent';
import { useSessionStore } from '@/store/session';

/**
 * Cookie banner (T6.9b). Shown until the shopper chooses; the choice lives in a cookie for a
 * year and, for a signed-in shopper, is also recorded against the account as the `analytics`
 * consent. Essential cookies need no consent and are not asked about.
 */
export function ConsentBanner() {
  const [open, setOpen] = useState(false);
  const signedIn = useSessionStore((s) => s.status === 'signed_in');

  useEffect(() => {
    setOpen(readConsentChoice() === null);
  }, []);

  if (!open) return null;

  const choose = (analytics: boolean) => {
    saveConsentChoice(analytics);
    setOpen(false);
    if (signedIn) setConsent('analytics', analytics).catch(() => undefined);
  };

  return (
    <section
      role="dialog"
      aria-labelledby="consent-title"
      data-testid="consent-banner"
      className="fixed inset-x-0 bottom-20 z-40 mx-auto max-w-md px-4 md:bottom-4"
    >
      <div className="rounded-card border border-line bg-white p-4 shadow-sticky">
        <h2 id="consent-title" className="text-base font-extrabold">
          {t('consent.title')}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {t('consent.text')}{' '}
          <Link href="/legal/privacy" className="font-bold text-coral">
            {t('legal.privacy')}
          </Link>
        </p>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => choose(false)}
            className="tap inline-flex flex-1 items-center justify-center rounded-pill border-2 border-ink bg-white text-sm font-bold text-ink"
          >
            {t('consent.essential')}
          </button>
          <button
            type="button"
            onClick={() => choose(true)}
            className="tap inline-flex flex-1 items-center justify-center rounded-pill bg-coral text-sm font-bold text-white"
          >
            {t('consent.allow')}
          </button>
        </div>
      </div>
    </section>
  );
}
