import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { MarketContext } from './market-context';
import { resolveMarketCode } from './market-resolver';
import { MarketsRepository } from './markets.repository';
import type { MarketRecord } from './market.types';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      market?: MarketRecord;
    }
  }
}

const CACHE_TTL_MS = 60_000;

/** Resolves the request market (host, then X-Market, then MARKET_DEFAULT) and loads its record. */
@Injectable()
export class MarketMiddleware implements NestMiddleware {
  private cache: { at: number; byCode: Map<string, MarketRecord> } | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly markets: MarketsRepository,
    private readonly context: MarketContext,
  ) {}

  async use(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const resolved = resolveMarketCode({
      host: req.headers.host,
      header: req.header('x-market'),
      hosts: this.config.marketHosts,
      fallback: this.config.marketDefault,
    });
    if (!resolved.ok) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Unknown market',
        issues: [{ path: ['X-Market'], message: `Unknown market "${resolved.raw}"` }],
      });
    }
    const market = (await this.load()).get(resolved.code);
    if (!market || !market.active) {
      throw new ServiceUnavailableException(`Market ${resolved.code} is not open`);
    }
    req.market = market;
    this.context.run(market, () => next());
  }

  private async load(): Promise<Map<string, MarketRecord>> {
    if (this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) return this.cache.byCode;
    const rows = await this.markets.findAll();
    const byCode = new Map(rows.map((m) => [m.code, m] as const));
    this.cache = { at: Date.now(), byCode };
    return byCode;
  }
}
