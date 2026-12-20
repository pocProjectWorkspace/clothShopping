import { NestFactory } from '@nestjs/core';
import { Client } from '@opensearch-project/opensearch';
import { Redis } from 'ioredis';

import { AppModule } from '../src/app.module';
import { createDb } from '../src/db/db.module';
import { runMigrations } from '../src/db/migrate';
import { seedAll } from '../src/db/seed';
import { SearchIndexer } from '../src/search/search-indexer';
import { E2E_ENV } from './env';

/**
 * Before the suite: migrate the throwaway database from zero, seed it, empty the test Redis db,
 * drop last run's search indexes and build fresh ones. Suites then share the indexes read-only,
 * except the index-management suite, which uses its own prefix.
 */
export default async function setup(): Promise<void> {
  for (const [key, value] of Object.entries(E2E_ENV)) process.env[key] ??= value;

  const url = process.env['DATABASE_URL']!;
  await runMigrations(url, { fromZero: true });
  const { pool, db } = createDb(url);
  try {
    await seedAll(db);
  } finally {
    await pool.end();
  }

  // OTP challenges and rate-limit counters from a previous run would otherwise leak into this one.
  const redis = new Redis(process.env['REDIS_URL']!);
  try {
    await redis.flushdb();
  } finally {
    redis.disconnect();
  }

  const search = new Client({ node: process.env['OPENSEARCH_URL']! });
  try {
    await search.indices.delete({ index: 'kapda_test*' }, { ignore: [404] });
  } finally {
    await search.close();
  }

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  try {
    await app.get(SearchIndexer).reindexAll();
  } finally {
    await app.close();
  }
}
