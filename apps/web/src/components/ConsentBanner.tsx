'use client';

import { t } from '@kapda/catalog';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { readConsentChoice, saveConsentChoice, setConsent } from '@/lib/consent';
import { CONSENT_COOKIE } from '@/lib/consent.logic';
import { useSessionStore } from '@/store/session';

const BANNER_ID = 'consent-banner';

/**
 * Runs while the HTML is still parsing, long before hydration: a shopper who has not answered
 * sees the banner with the first paint. Mounting it after hydration made the banner's late paint
 * the page's Largest Contentful Paint on a throttled phone (about 3 s instead of under 1 s).
 */
const REVEAL_SCRIPT = `if(!/(^|; )${CONSENT_COOKIE}=/.test(document.cookie)){var b=document.getElementById('${BANNER_ID}');if(b)b.removeAttribute('hidden')}`;

/**
 * Cookie banner (T6.9b). Shown until the shopper chooses; the choice lives in a cookie for a
 * year and, for a signed-in shopper, is also recorded against the account as the `analytics`
 * consent. Essential cookies need no consent and are not asked about.
 */
export function ConsentBanner() {
  // null until the client has read the cookie; the server renders the banner hidden and the
  // inline script below reveals it when there is no cookie, so React never has to paint it late.
  const [open, setOpen] = useState<boolean | null>(null);
  const signedIn = useSessionStore((s) => s.status === 'signed_in');

  useEffect(() => {
    setOpen(readConsentChoice() === null);
  }, []);

  const choose = (analytics: boolean) => {
    saveConsentChoice(analytics);
    setOpen(false);
    if (signedIn) setConsent('analytics', analytics).catch(() => undefined);
  };

  return (
    <>
      <section
        id={BANNER_ID}
        role="dialog"
        aria-labelledby="consent-title"
        data-testid="consent-banner"
        hidden={open !== true}
        suppressHydrationWarning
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
      <script dangerouslySetInnerHTML={{ __html: REVEAL_SCRIPT }} />
    </>
  );
}
