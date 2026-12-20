import type { ProductSummaryView } from '@kapda/catalog';
import Image from 'next/image';
import Link from 'next/link';

import { Price } from './Price';
import { RatingBadge } from './RatingBadge';
import { WishlistButton } from './WishlistButton';

/** A listing card. Everything shown, including the price, comes priced from the API. */
export function ProductCard({
  product,
  priority = false,
}: {
  product: ProductSummaryView;
  priority?: boolean;
}) {
  return (
    <article className="relative">
      <Link href={`/p/${product.slug}`} className="block">
        <div className="relative aspect-[4/5] overflow-hidden rounded-card bg-coral-soft">
          <Image
            src={product.image.src}
            alt={product.image.alt}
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
      <Price {...product.price} />
      <div className="absolute end-2 top-2">
        <WishlistButton productId={product.id} title={product.title} />
      </div>
    </article>
  );
}
