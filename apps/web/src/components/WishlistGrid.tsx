'use client';

import { t } from '@kapda/catalog';

import { EmptyState } from '@/components/EmptyState';
import { HeartIcon } from '@/components/icons';
import { ProductGrid } from '@/components/ProductGrid';
import { getProductsByIds } from '@/lib/catalogue';
import { useHydrated } from '@/lib/hydration';
import { useWishlistStore } from '@/store/wishlist';

export function WishlistGrid() {
  const hydrated = useHydrated();
  const ids = useWishlistStore((s) => s.ids);
  if (!hydrated) {
    return (
      <div className="px-4 pt-2">
        <div className="h-40 animate-pulse rounded-card bg-line" />
      </div>
    );
  }
  const products = getProductsByIds(ids);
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
