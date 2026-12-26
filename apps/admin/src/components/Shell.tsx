'use client';

import { t } from '@kapda/catalog';
import type { MessageKey } from '@kapda/catalog';
import { maskPhone } from '@kapda/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { ReactNode } from 'react';

import { logout, probeStaff, useSession } from '@/lib/auth';
import { sectionForPath, sectionsFor } from '@/lib/nav';
import { useSessionStore } from '@/store/session';

/**
 * Sidebar and header around every console screen. Sends guests to sign in, sessions without
 * 2-step verification to set it up, and non-staff away; shows only the sections the roles allow.
 */
export function Shell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const session = useSession();
  const setStaffState = useSessionStore((s) => s.setStaffState);

  useEffect(() => {
    if (session.status === 'guest') router.replace('/login');
  }, [session.status, router]);

  useEffect(() => {
    if (session.status !== 'signed_in' || session.staffState !== 'unchecked') return;
    let cancelled = false;
    probeStaff()
      .then((state) => !cancelled && setStaffState(state))
      .catch(() => !cancelled && setStaffState('not_staff'));
    return () => {
      cancelled = true;
    };
  }, [session.status, session.staffState, setStaffState]);

  useEffect(() => {
    if (session.staffState === 'enrol' || session.staffState === 'verify') router.replace('/totp');
  }, [session.staffState, router]);

  if (session.status !== 'signed_in' || session.staffState === 'unchecked') {
    return (
      <p className="p-8 text-sm text-muted" aria-busy>
        {t('admin.loading')}
      </p>
    );
  }
  if (session.staffState === 'not_staff') {
    return (
      <section className="mx-auto mt-16 max-w-sm rounded-card border border-line bg-white p-6 text-center">
        <p className="font-bold">{t('admin.staffOnly')}</p>
        <button
          type="button"
          onClick={() => void logout().then(() => router.replace('/login'))}
          className="tap mt-4 inline-flex items-center justify-center rounded-pill border-2 border-ink px-6 font-bold"
        >
          {t('admin.signOut')}
        </button>
      </section>
    );
  }
  if (session.staffState !== 'ok') return null;

  const roles = session.user?.roles ?? [];
  const current = sectionForPath(pathname);
  return (
    <div className="flex min-h-dvh">
      <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-white print:hidden">
        <Link href="/" className="px-5 py-4 text-xl font-extrabold text-coral">
          {t('admin.title')}
        </Link>
        <nav aria-label={t('admin.dashboard.sections')} className="flex flex-col px-3">
          {sectionsFor(roles).map((s) => (
            <Link
              key={s.key}
              href={s.href}
              aria-current={current?.key === s.key ? 'page' : undefined}
              className={`tap flex items-center rounded-card px-3 text-sm font-semibold ${
                current?.key === s.key ? 'bg-coral-soft text-coral' : 'text-ink hover:bg-cream'
              }`}
            >
              {t(`admin.nav.${s.key}` as MessageKey)}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-end gap-4 border-b border-line bg-white/80 px-6 py-3 text-sm print:hidden">
          <span className="text-muted">
            {t('admin.dashboard.signedInAs', {
              phone: session.user?.phone ? maskPhone(session.user.phone) : '',
            })}
          </span>
          <button
            type="button"
            onClick={() => void logout().then(() => router.replace('/login'))}
            className="tap inline-flex items-center justify-center rounded-pill border-2 border-ink px-4 font-bold"
          >
            {t('admin.signOut')}
          </button>
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
