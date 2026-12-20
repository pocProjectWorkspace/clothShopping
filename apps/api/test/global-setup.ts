import { createDb } from '../src/db/db.module';
import { runMigrations } from '../src/db/migrate';
import { seedAll } from '../src/db/seed';

/** Migrates the throwaway test database from zero and seeds it before the e2e suite. */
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
}
