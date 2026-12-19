'use client';

import { t } from '@kapda/catalog';

import { useHydrated } from '@/lib/hydration';
import { useWishlistStore } from '@/store/wishlist';

import { HeartIcon } from './icons';

export function WishlistButton({
  productId,
  title,
  className = '',
}: {
  productId: string;
  title: string;
  className?: string;
}) {
  const hydrated = useHydrated();
  const saved = useWishlistStore((s) => s.ids.includes(productId));
  const toggle = useWishlistStore((s) => s.toggle);
  const on = hydrated && saved;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? t('card.wishlistRemove', { title }) : t('card.wishlistAdd', { title })}
      onClick={() => toggle(productId)}
      className={`tap inline-flex items-center justify-center rounded-full bg-white shadow-card transition-transform active:scale-90 ${
        on ? 'text-coral' : 'text-ink'
      } ${className}`}
    >
      <HeartIcon filled={on} />
    </button>
  );
}
