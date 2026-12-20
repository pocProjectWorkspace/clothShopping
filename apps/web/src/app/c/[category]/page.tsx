import { productSorts, t } from '@kapda/catalog';
import type { ProductSort } from '@kapda/catalog';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { GridSkeleton } from '@/components/GridSkeleton';
import { PageHeader } from '@/components/PageHeader';
import { ProductGrid } from '@/components/ProductGrid';
import { SortSelect } from '@/components/SortSelect';
import { getCategory, listProducts } from '@/lib/catalogue';

type Params = Promise<{ category: string }>;
type SearchParams = Promise<{ sort?: string | string[] }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const category = await getCategory((await params).category);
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
  const category = await getCategory(slug);
  if (!category) notFound();
  const sort = pickSort((await searchParams).sort);
  const page = await listProducts({ category: category.slug, sort, pageSize: 48 });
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
      <Suspense fallback={<GridSkeleton className="px-4 pt-14" />}>
        <Results {...props} />
      </Suspense>
    </main>
  );
}
