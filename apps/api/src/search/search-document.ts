import { fromPrice } from '@kapda/catalog';
import type { FromPrice, MarketCode, MediaItem, Product } from '@kapda/catalog';

/** One product in one market, as stored in that market's search index. */
export interface SearchDocument {
  id: string;
  slug: string;
  title: string;
  categorySlug: string;
  categoryName: string;
  colour: string | null;
  fabric: string | null;
  sizes: string[];
  attributes: Record<string, string>;
  price: FromPrice;
  rating: number;
  ratingCount: number;
  inStock: boolean;
  image: MediaItem;
  mediaCount: number;
  /** Full-text field: title, category, attribute values and description. */
  text: string;
  /** Autocomplete field: the title only, so a prefix never pulls in a whole category. */
  suggest: string;
  popularity: number;
  createdAt: string;
}

/** Null when the product is not sold in the market, which also means "delete it from that index". */
export function toSearchDocument(
  product: Product,
  market: MarketCode,
  categoryName?: string,
): SearchDocument | null {
  const price = fromPrice(product, market);
  const image = product.media[0];
  if (!price || !image) return null;
  const name = categoryName ?? titleCase(product.categorySlug);
  return {
    id: product.id,
    slug: product.slug,
    title: product.title,
    categorySlug: product.categorySlug,
    categoryName: name,
    colour: product.attributes['colour'] ?? product.variants[0]?.colour ?? null,
    fabric: product.attributes['fabric'] ?? null,
    sizes: [...new Set(product.variants.map((v) => v.size))],
    attributes: product.attributes,
    price,
    rating: product.rating,
    ratingCount: product.ratingCount,
    // Stock levels arrive with the inventory module (T5.3); until then everything is purchasable.
    inStock: true,
    image,
    mediaCount: product.media.length,
    text: [product.title, name, ...Object.values(product.attributes), product.description].join(
      ' ',
    ),
    suggest: product.title,
    popularity: product.ratingCount,
    createdAt: product.createdAt,
  };
}

function titleCase(slug: string): string {
  return slug
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
