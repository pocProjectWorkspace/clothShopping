import { BadRequestException, createParamDecorator } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { isMarketCode } from '@kapda/catalog';
import type { MarketCode } from '@kapda/catalog';
import type { Request } from 'express';

/**
 * Resolves the request market from the `X-Market` header, defaulting to IN.
 * T1.5 replaces this with host-based middleware and a MarketContext provider.
 */
export const Market = createParamDecorator((_data: unknown, ctx: ExecutionContext): MarketCode => {
  const req = ctx.switchToHttp().getRequest<Request>();
  const raw = req.header('x-market') ?? 'IN';
  const code = raw.trim().toUpperCase();
  if (!isMarketCode(code)) {
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      message: 'Unknown market',
      issues: [{ path: ['X-Market'], message: `Unknown market "${raw}"` }],
    });
  }
  return code;
});
