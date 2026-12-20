import { NestFactory } from '@nestjs/core';

import { AppModule } from '../app.module';
import { SearchIndexer } from './search-indexer';

/** `pnpm --filter api search:reindex`: rebuilds every market's products index from Postgres. */
async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const counts = await app.get(SearchIndexer).reindexAll();
    console.log(`Reindexed products: ${JSON.stringify(counts)}`);
  } finally {
    await app.close();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
