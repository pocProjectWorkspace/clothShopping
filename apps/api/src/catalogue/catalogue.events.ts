import { Global, Injectable, Module } from '@nestjs/common';

export type ProductChangedListener = (productId: string) => Promise<void> | void;

/**
 * In-process catalogue events. Anything that changes what shoppers see for a product
 * (media, prices, status, stock) reports it here; the search indexer listens.
 */
@Injectable()
export class CatalogueEvents {
  private readonly listeners: ProductChangedListener[] = [];

  onProductChanged(listener: ProductChangedListener): void {
    this.listeners.push(listener);
  }

  /** Resolves when every listener has run. A listener that throws never fails the caller. */
  async productChanged(productId: string): Promise<void> {
    await Promise.all(
      this.listeners.map(async (listener) => {
        try {
          await listener(productId);
        } catch {
          // Listeners log their own failures; the write that triggered the event already succeeded.
        }
      }),
    );
  }
}

@Global()
@Module({ providers: [CatalogueEvents], exports: [CatalogueEvents] })
export class CatalogueEventsModule {}
