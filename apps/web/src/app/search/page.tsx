import { t } from '@kapda/catalog';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { ProductGrid } from '@/components/ProductGrid';
import { RecentSearches } from '@/components/RecentSearches';
import { SearchForm } from '@/components/SearchForm';
import { listProducts, searchProducts } from '@/lib/catalogue';

export const metadata: Metadata = { title: t('search.title') };

type SearchParams = Promise<{ q?: string | string[] }>;

async function Popular() {
  const page = await listProducts({ sort: 'popular', pageSize: 4 });
  return <ProductGrid products={page.items} />;
}

async function Results({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? '';
  if (!q) {
    return (
      <>
        <div className="px-4 pt-2">
          <SearchForm autoFocus placeholder={t('search.placeholder')} />
        </div>
        <RecentSearches />
        <section className="px-4 pt-6">
          <h2 className="mb-3 text-sm font-bold text-muted">{t('search.suggestions')}</h2>
          <Popular />
        </section>
      </>
    );
  }
  const page = await searchProducts(q, { pageSize: 48 });
  return (
    <>
      <div className="px-4 pt-2">
        <SearchForm key={q} initial={q} placeholder={t('search.placeholder')} />
      </div>
      <h2 className="px-4 pb-3 pt-4 text-sm font-bold text-muted">
        {t('search.resultsFor', { query: q })}
      </h2>
      {page.total === 0 ? (
        <EmptyState title={t('search.empty', { query: q })} hint={t('search.emptyHint')} />
      ) : (
        <div className="px-4">
          <ProductGrid products={page.items} />
        </div>
      )}
    </>
  );
}

export default function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main>
      <PageHeader title={t('search.title')} backHref="/" />
      <Suspense
        fallback={
          <div className="px-4 pt-2">
            <div className="h-12 animate-pulse rounded-card bg-line" />
          </div>
        }
      >
        <Results searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
