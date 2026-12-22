'use client';

import { t } from '@kapda/catalog';
import type { MessageKey } from '@kapda/catalog';
import Link from 'next/link';

import { sectionsFor } from '@/lib/nav';
import { useSessionStore } from '@/store/session';

export default function DashboardPage() {
  const user = useSessionStore((s) => s.user);
  const roles = user?.roles.filter((r) => r !== 'shopper') ?? [];
  return (
    <section>
      <h1 className="text-xl font-extrabold">{t('admin.dashboard.title')}</h1>
      <p className="mt-1 text-sm text-muted">
        {t('admin.dashboard.roles', { roles: roles.join(', ') })}
      </p>
      <h2 className="mt-6 mb-2 text-base font-bold">{t('admin.dashboard.sections')}</h2>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {sectionsFor(roles)
          .filter((s) => s.key !== 'dashboard')
          .map((s) => (
            <li key={s.key}>
              <Link
                href={s.href}
                className="block rounded-card border border-line bg-white p-4 font-semibold hover:border-coral"
              >
                {t(`admin.nav.${s.key}` as MessageKey)}
              </Link>
            </li>
          ))}
      </ul>
    </section>
  );
}
