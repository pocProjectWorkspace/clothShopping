'use client';

import { t } from '@kapda/catalog';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { logout } from '@/lib/auth';
import { deleteMyAccount, downloadMyData, fetchConsents, setConsent } from '@/lib/consent';

/** Marketing consent, data export and account deletion (T6.9b; DPDP Act and PDPL rights). */
export function PrivacyControls() {
  const router = useRouter();
  const [marketing, setMarketing] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<'marketing' | 'export' | 'delete' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    fetchConsents()
      .then((r) => setMarketing(r.items.find((i) => i.purpose === 'marketing')?.granted ?? false))
      .catch(() => setMarketing(false));
  }, []);

  const run = async (kind: 'marketing' | 'export' | 'delete', action: () => Promise<void>) => {
    setBusy(kind);
    setError(false);
    try {
      await action();
    } catch {
      setError(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-card border border-line bg-white p-4">
      <h2 className="text-base font-extrabold">{t('account.privacy')}</h2>

      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          role="switch"
          aria-checked={marketing === true}
          checked={marketing === true}
          disabled={marketing === null || busy !== null}
          onChange={(e) => {
            const next = e.target.checked;
            setMarketing(next);
            void run('marketing', async () => {
              await setConsent('marketing', next);
            });
          }}
          className="mt-1 size-5 accent-coral"
        />
        <span className="min-w-0">
          <span className="block font-bold text-ink">{t('account.marketing')}</span>
          <span className="block text-sm text-muted">{t('account.marketingHint')}</span>
        </span>
      </label>

      <button
        type="button"
        disabled={busy !== null}
        onClick={() => void run('export', downloadMyData)}
        className="tap inline-flex items-center justify-center rounded-pill border-2 border-ink bg-white font-bold text-ink disabled:opacity-60"
      >
        {t('account.downloadData')}
      </button>
      <p className="-mt-2 text-xs text-muted">{t('account.downloadDataHint')}</p>

      {confirming ? (
        <div className="flex flex-col gap-2 rounded-card bg-cream p-3">
          <p className="text-sm text-ink">{t('account.deleteConfirm')}</p>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              void run('delete', async () => {
                await deleteMyAccount();
                await logout();
                router.replace('/');
              })
            }
            className="tap inline-flex items-center justify-center rounded-pill bg-coral font-bold text-white disabled:opacity-60"
          >
            {t('account.deleteConfirmButton')}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="tap inline-flex items-center justify-center rounded-pill bg-white font-bold text-ink"
          >
            {t('account.deleteCancel')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => setConfirming(true)}
          className="tap inline-flex items-center justify-center rounded-pill text-sm font-bold text-coral"
        >
          {t('account.deleteAccount')}
        </button>
      )}

      {error && (
        <p role="alert" className="text-sm font-semibold text-coral">
          {t('error.title')}
        </p>
      )}

      <nav
        aria-label={t('account.policies')}
        className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-sm"
      >
        <Link href="/legal/privacy" className="font-bold text-ink">
          {t('legal.privacy')}
        </Link>
        <Link href="/legal/terms" className="font-bold text-ink">
          {t('legal.terms')}
        </Link>
        <Link href="/legal/returns" className="font-bold text-ink">
          {t('legal.returns')}
        </Link>
      </nav>
    </section>
  );
}
