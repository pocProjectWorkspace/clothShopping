'use client';

import { t } from '@kapda/catalog';
import type { PageView, ProductSummaryView } from '@kapda/catalog';
import { useEffect, useState } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { GridSkeleton } from '@/components/GridSkeleton';
import { HeartIcon } from '@/components/icons';
import { ProductGrid } from '@/components/ProductGrid';
import { apiFetch } from '@/lib/api';
import { useHydrated } from '@/lib/hydration';
import { useWishlistStore } from '@/store/wishlist';

/** Saved product ids live on the device; the cards come from the API, priced for this market. */
export function WishlistGrid() {
  const hydrated = useHydrated();
  const ids = useWishlistStore((s) => s.ids);
  const [products, setProducts] = useState<ProductSummaryView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const key = ids.join(',');

  useEffect(() => {
    if (!hydrated) return;
    if (ids.length === 0) {
      setProducts([]);
      return;
    }
    const controller = new AbortController();
    apiFetch<PageView<ProductSummaryView>>('/v1/products', {
      query: { ids },
      signal: controller.signal,
    })
      .then((page) => {
        setProducts(page.items);
        setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
    // `key` stands in for the ids array so a new array with the same ids does not refetch.
  }, [hydrated, key]);

  if (failed) {
    return <EmptyState title={t('error.title')} hint={t('error.retry')} />;
  }
  if (!hydrated || products === null) {
    return <GridSkeleton count={4} className="px-4 pt-2" />;
  }
  if (products.length === 0) {
    return (
      <EmptyState
        icon={<HeartIcon size={40} />}
        title={t('wishlist.empty')}
        hint={t('wishlist.emptyHint')}
        action={{ href: '/', label: t('wishlist.browse') }}
      />
    );
  }
  return (
    <div className="px-4 pt-2">
      <ProductGrid products={products} />
    </div>
  );
}
