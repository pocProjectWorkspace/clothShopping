import { productSorts, t } from '@kapda/catalog';
import type { ProductSort } from '@kapda/catalog';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { ProductGrid } from '@/components/ProductGrid';
import { SortSelect } from '@/components/SortSelect';
import { getCategory, listCategories, listProducts } from '@/lib/catalogue';

type Params = Promise<{ category: string }>;
type SearchParams = Promise<{ sort?: string | string[] }>;

export function generateStaticParams() {
  return listCategories().map((c) => ({ category: c.slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const category = getCategory((await params).category);
  return { title: category?.name ?? t('category.notFound') };
}

function pickSort(raw: string | string[] | undefined): ProductSort {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (productSorts as readonly string[]).includes(value ?? '')
    ? (value as ProductSort)
    : 'popular';
}

async function Results({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { category: slug } = await params;
  const category = getCategory(slug);
  if (!category) notFound();
  const sort = pickSort((await searchParams).sort);
  const page = listProducts({ categorySlug: category.slug, sort, pageSize: 48 });
  return (
    <>
      <PageHeader title={category.name} backHref="/c" trailing={<SortSelect value={sort} />} />
      <p className="px-4 pb-3 text-sm text-muted">{t('category.results', { count: page.total })}</p>
      {page.total === 0 ? (
        <EmptyState title={t('category.empty')} hint={t('category.emptyHint')} />
      ) : (
        <div className="px-4">
          <ProductGrid products={page.items} />
        </div>
      )}
    </>
  );
}

export default function CategoryPage(props: { params: Params; searchParams: SearchParams }) {
  return (
    <main>
      <Suspense fallback={<GridSkeleton />}>
        <Results {...props} />
      </Suspense>
    </main>
  );
}

function GridSkeleton() {
  return (
    <div className="px-4 pt-14" aria-hidden>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="aspect-[4/5] animate-pulse rounded-card bg-line" />
        ))}
      </div>
    </div>
  );
}
