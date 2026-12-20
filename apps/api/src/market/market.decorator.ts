import { createParamDecorator } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import type { MarketRecord } from './market.types';

/** The market record MarketMiddleware resolved for this request (host, then X-Market, then default). */
export const Market = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): MarketRecord => {
    const market = ctx.switchToHttp().getRequest<Request>().market;
    if (!market) throw new Error('@Market() used on a route that MarketMiddleware does not cover');
    return market;
  },
);
