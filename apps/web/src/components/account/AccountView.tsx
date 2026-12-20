'use client';

import { t } from '@kapda/catalog';
import { useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { UserIcon } from '@/components/icons';
import { logout, useSession } from '@/lib/auth';
import { maskPhone } from '@/lib/otp.logic';
import { useSessionStore } from '@/store/session';

export function AccountView() {
  const session = useSession();
  const signOut = useSessionStore((s) => s.signOut);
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
      <EmptyState
        icon={<UserIcon size={40} />}
        title={t('account.title')}
        hint={t('account.signInHint')}
        action={{ href: '/login', label: t('account.signIn') }}
      />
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
      <p className="text-sm text-muted">{t('account.ordersSoon')}</p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await logout();
          } catch {
            // The cookie may already be gone; the local session ends either way.
          } finally {
            signOut();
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
