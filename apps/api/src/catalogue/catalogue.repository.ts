import type { Category, Page, Product, ProductQuery, Variant } from '@kapda/catalog';

export interface VariantHit {
  product: Product;
  variant: Variant;
}

/** Read side of the catalogue. The demo implementation is replaced by Postgres in T2.6. */
export interface CatalogueRepository {
  listCategories(): Promise<Category[]>;
  getCategoryBySlug(slug: string): Promise<Category | null>;
  getCategoryById(id: string): Promise<Category | null>;
  queryProducts(query: ProductQuery): Promise<Page<Product>>;
  getProductBySlug(slug: string): Promise<Product | null>;
  /** Live products for a set of ids, in no particular order; unknown ids are skipped. */
  findProducts(ids: readonly string[]): Promise<Product[]>;
  findVariants(variantIds: readonly string[]): Promise<Map<string, VariantHit>>;
}

export const CATALOGUE_REPOSITORY = Symbol('CatalogueRepository');
