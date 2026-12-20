import { Global, Inject, Module } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;

export const DRIZZLE = Symbol('Drizzle');
export const PG_POOL = Symbol('PgPool');

export function createDb(connectionString: string): { pool: Pool; db: Db } {
  const pool = new Pool({ connectionString, max: 10 });
  return { pool, db: drizzle({ client: pool, schema }) };
}

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        new Pool({ connectionString: config.databaseUrl, max: 10 }),
    },
    {
      provide: DRIZZLE,
      inject: [PG_POOL],
      useFactory: (pool: Pool): Db => drizzle({ client: pool, schema }),
    },
  ],
  exports: [DRIZZLE, PG_POOL],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
