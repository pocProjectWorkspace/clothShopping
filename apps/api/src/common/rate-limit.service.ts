import { HttpException, Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';

import { REDIS } from '../redis/redis.module';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/** 429 carrying the seconds a client should wait; the exception filter turns it into Retry-After. */
export class RateLimitedException extends HttpException {
  constructor(public readonly retryAfterSeconds: number) {
    super(
      {
        statusCode: 429,
        error: 'Too Many Requests',
        message: 'Too many attempts. Please try again later.',
        retryAfterSeconds,
      },
      429,
    );
  }
}

/** Fixed-window counters in Redis: INCR, with the TTL set when the window starts. */
@Injectable()
export class RateLimitService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const redisKey = `rl:${key}`;
    const count = await this.redis.incr(redisKey);
    if (count === 1) await this.redis.expire(redisKey, windowSeconds);
    let ttl = await this.redis.ttl(redisKey);
    if (ttl < 0) {
      // The key lost its TTL (expire failed between the two calls); never leave a counter immortal.
      await this.redis.expire(redisKey, windowSeconds);
      ttl = windowSeconds;
    }
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      retryAfterSeconds: ttl,
    };
  }

  /** Counts a hit and throws 429 when the window's limit is exceeded. */
  async enforce(key: string, limit: number, windowSeconds: number): Promise<void> {
    const result = await this.hit(key, limit, windowSeconds);
    if (!result.allowed) throw new RateLimitedException(result.retryAfterSeconds);
  }
}
