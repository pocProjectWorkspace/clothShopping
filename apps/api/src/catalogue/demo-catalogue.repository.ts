import { Injectable } from '@nestjs/common';
import { demoCategories, demoProducts, queryProducts } from '@kapda/catalog';
import type { Category, Page, Product, ProductQuery } from '@kapda/catalog';

import type { CatalogueRepository, VariantHit } from './catalogue.repository';

@Injectable()
export class DemoCatalogueRepository implements CatalogueRepository {
  private readonly categories = [...demoCategories].sort((a, b) => a.position - b.position);
  private readonly variantIndex = new Map<string, VariantHit>(
    demoProducts.flatMap((product) =>
      product.variants.map((variant) => [variant.id, { product, variant }] as const),
    ),
  );

  async listCategories(): Promise<Category[]> {
    return this.categories;
  }

  async getCategoryBySlug(slug: string): Promise<Category | null> {
    return this.categories.find((c) => c.slug === slug) ?? null;
  }

  async getCategoryById(id: string): Promise<Category | null> {
    return this.categories.find((c) => c.id === id) ?? null;
  }

  async queryProducts(query: ProductQuery): Promise<Page<Product>> {
    return queryProducts(demoProducts, query);
  }

  async getProductBySlug(slug: string): Promise<Product | null> {
    return demoProducts.find((p) => p.slug === slug) ?? null;
  }

  async findVariants(variantIds: readonly string[]): Promise<Map<string, VariantHit>> {
    const hits = new Map<string, VariantHit>();
    for (const id of variantIds) {
      const hit = this.variantIndex.get(id);
      if (hit) hits.set(id, hit);
    }
    return hits;
  }
}
