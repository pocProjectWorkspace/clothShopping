import { Client } from '@opensearch-project/opensearch';
import { Redis } from 'ioredis';

import { createDb } from '../src/db/db.module';
import { runMigrations } from '../src/db/migrate';
import { seedAll } from '../src/db/seed';

/** Migrates the throwaway test database from zero, seeds it and empties the test Redis db before the suite. */
export default async function setup(): Promise<void> {
  const url =
    process.env['DATABASE_URL_TEST'] ?? 'postgres://kapda:kapda@localhost:5433/kapda_test';
  await runMigrations(url, { fromZero: true });
  const { pool, db } = createDb(url);
  try {
    await seedAll(db);
  } finally {
    await pool.end();
  }
  // OTP challenges and rate-limit counters from a previous run would otherwise leak into this one.
  const redis = new Redis(process.env['REDIS_URL'] ?? 'redis://localhost:6380/1');
  try {
    await redis.flushdb();
  } finally {
    redis.disconnect();
  }
  // Search indexes from a previous run go too; suites that need them rebuild them.
  const search = new Client({ node: process.env['OPENSEARCH_URL'] ?? 'http://localhost:9200' });
  try {
    await search.indices.delete({ index: 'kapda_test_*' }, { ignore: [404] });
  } finally {
    await search.close();
  }
}
