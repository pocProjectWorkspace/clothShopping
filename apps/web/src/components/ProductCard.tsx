import { fromPrice } from '@kapda/catalog';
import type { Product } from '@kapda/catalog';
import Image from 'next/image';
import Link from 'next/link';

import { marketCode } from '@/lib/market';

import { Price } from './Price';
import { RatingBadge } from './RatingBadge';
import { WishlistButton } from './WishlistButton';

export function ProductCard({
  product,
  priority = false,
}: {
  product: Product;
  priority?: boolean;
}) {
  const price = fromPrice(product, marketCode);
  const image = product.media[0];
  if (!price || !image) return null;
  return (
    <article className="relative">
      <Link href={`/p/${product.slug}`} className="block">
        <div className="relative aspect-[4/5] overflow-hidden rounded-card bg-coral-soft">
          <Image
            src={image.src}
            alt={image.alt}
            fill
            sizes="(min-width: 768px) 25vw, 50vw"
            priority={priority}
            className="object-cover"
          />
          <div className="absolute bottom-2 start-2">
            <RatingBadge rating={product.rating} count={product.ratingCount} />
          </div>
        </div>
        <h3 className="mt-2 truncate text-sm font-semibold text-ink">{product.title}</h3>
      </Link>
      <Price {...price} />
      <div className="absolute end-2 top-2">
        <WishlistButton productId={product.id} title={product.title} />
      </div>
    </article>
  );
}
