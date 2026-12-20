import { Inject, Injectable, Optional } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { REDIS } from '../redis/redis.module';
import { SEARCH_CLIENT } from '../search/search-client';
import type { SearchClient } from '../search/search-client';

/** Milliseconds a single dependency probe may take before it counts as failed. */
export const HEALTH_PROBE_TIMEOUT_MS = Symbol('HealthProbeTimeoutMs');

export type CheckResult = 'ok' | 'fail';

/** `degraded`: the store works but search is down, so the instance stays in rotation. */
export type HealthStatus = 'ok' | 'degraded' | 'fail';

export interface HealthReport {
  status: HealthStatus;
  checks: { db: CheckResult; redis: CheckResult; search: CheckResult };
}

@Injectable()
export class HealthService {
  private readonly timeoutMs: number;

  constructor(
    @Inject(DRIZZLE) private readonly db: Pick<Db, 'execute'>,
    @Inject(REDIS) private readonly redis: Pick<Redis, 'ping'>,
    @Inject(SEARCH_CLIENT) private readonly search: Pick<SearchClient, 'ping'>,
    @Optional() @Inject(HEALTH_PROBE_TIMEOUT_MS) timeoutMs?: number,
  ) {
    this.timeoutMs = timeoutMs ?? 2000;
  }

  async check(): Promise<HealthReport> {
    const [db, redis, search] = await Promise.all([
      this.probe(() => this.db.execute(sql`select 1`)),
      this.probe(() => this.redis.ping()),
      this.probe(async () => {
        const res = await this.search.ping();
        if (!res.body) throw new Error('search did not answer');
      }),
    ]);
    const status: HealthStatus =
      db !== 'ok' || redis !== 'ok' ? 'fail' : search === 'ok' ? 'ok' : 'degraded';
    return { status, checks: { db, redis, search } };
  }

  private async probe(run: () => Promise<unknown>): Promise<CheckResult> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('health probe timed out')), this.timeoutMs);
    });
    try {
      await Promise.race([run(), timeout]);
      return 'ok';
    } catch {
      return 'fail';
    } finally {
      clearTimeout(timer);
    }
  }
}
