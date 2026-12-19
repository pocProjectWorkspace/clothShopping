'use client';

import { t } from '@kapda/catalog';
import Link from 'next/link';

import { useHydrated } from '@/lib/hydration';
import { useSearchStore } from '@/store/search';

export function RecentSearches() {
  const hydrated = useHydrated();
  const recent = useSearchStore((s) => s.recent);
  const clear = useSearchStore((s) => s.clear);
  if (!hydrated || recent.length === 0) return null;
  return (
    <section className="px-4 pt-5">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-bold text-muted">{t('search.recent')}</h2>
        <button type="button" onClick={clear} className="tap text-sm font-bold text-coral">
          {t('search.clear')}
        </button>
      </div>
      <ul className="flex flex-wrap gap-2">
        {recent.map((q) => (
          <li key={q}>
            <Link
              href={`/search?q=${encodeURIComponent(q)}`}
              className="tap inline-flex items-center rounded-pill border border-line bg-white px-3 text-sm font-semibold text-ink"
            >
              {q}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
