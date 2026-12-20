import { resolve } from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

import { createDb } from './db.module';

export const migrationsFolder = resolve(__dirname, '..', '..', 'drizzle');

/** Applies pending migrations. With `fromZero`, drops the public schema first (test databases only). */
export async function runMigrations(connectionString: string, opts: { fromZero?: boolean } = {}) {
  const { pool, db } = createDb(connectionString);
  try {
    if (opts.fromZero) {
      await db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
      await db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
      await db.execute(sql`CREATE SCHEMA public`);
    }
    await migrate(db, { migrationsFolder });
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  const url = process.env['DATABASE_URL'];
  if (!url) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  runMigrations(url)
    .then(() => console.log('Migrations applied'))
    .catch((err: unknown) => {
      console.error(err);
      process.exit(1);
    });
}
