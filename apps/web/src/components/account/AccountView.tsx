'use client';

import { t } from '@kapda/catalog';
import { maskPhone } from '@kapda/ui';
import Link from 'next/link';
import { useState } from 'react';

import { PrivacyControls } from '@/components/account/PrivacyControls';
import { EmptyState } from '@/components/EmptyState';
import { BagIcon, UserIcon } from '@/components/icons';
import { logout, useSession } from '@/lib/auth';

export function AccountView() {
  const session = useSession();
  const [busy, setBusy] = useState(false);

  if (session.status === 'unknown') {
    return (
      <div className="px-4 pt-2" aria-busy>
        <div className="h-28 animate-pulse rounded-card bg-line" />
      </div>
    );
  }

  if (session.status === 'guest' || !session.user) {
    return (
      <>
        <EmptyState
          icon={<UserIcon size={40} />}
          title={t('account.title')}
          hint={t('account.signInHint')}
          action={{ href: '/login', label: t('account.signIn') }}
        />
        <nav
          aria-label={t('account.policies')}
          className="flex flex-wrap justify-center gap-x-4 gap-y-1 px-4 text-sm"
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
      </>
    );
  }

  const { user } = session;
  return (
    <section className="flex flex-col gap-4 px-4 pt-2">
      <div className="flex items-center gap-3 rounded-card border border-line bg-white p-4">
        <span className="inline-flex size-12 items-center justify-center rounded-full bg-coral-soft text-coral">
          <UserIcon size={24} />
        </span>
        <div className="min-w-0">
          {user.name && <p className="truncate text-base font-bold text-ink">{user.name}</p>}
          <p className="text-sm text-muted">
            {t('account.signedInAs', { phone: user.phone ? maskPhone(user.phone) : '' })}
          </p>
        </div>
      </div>
      <Link
        href="/orders"
        className="flex items-center gap-3 rounded-card border border-line bg-white p-4 active:bg-cream"
      >
        <span className="inline-flex size-10 items-center justify-center rounded-full bg-cream text-ink">
          <BagIcon size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-ink">{t('account.orders')}</span>
          <span className="block text-sm text-muted">{t('account.ordersHint')}</span>
        </span>
      </Link>
      <PrivacyControls />
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await logout();
          } catch {
            // The cookie may already be gone; logout() ends the local session either way.
          } finally {
            setBusy(false);
          }
        }}
        className="tap inline-flex items-center justify-center rounded-pill border-2 border-ink bg-white font-bold text-ink disabled:opacity-60"
      >
        {t('account.signOut')}
      </button>
    </section>
  );
}
