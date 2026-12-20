import type { ProductSummaryView } from '@kapda/catalog';

import { ProductCard } from './ProductCard';

export function ProductGrid({ products }: { products: ProductSummaryView[] }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-3 lg:grid-cols-4">
      {products.map((p, i) => (
        <li key={p.id}>
          <ProductCard product={p} priority={i < 2} />
        </li>
      ))}
    </ul>
  );
}
