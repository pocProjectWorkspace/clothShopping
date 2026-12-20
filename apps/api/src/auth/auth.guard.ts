import { Inject, Injectable, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { verifyAccessToken } from './jwt';
import type { AccessClaims } from './jwt';

export interface AuthenticatedUser {
  id: string;
  roles: string[];
  claims: AccessClaims;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

/** Requires a valid Bearer access token and attaches `req.user`. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const header = req.header('authorization') ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token)
      throw new UnauthorizedException('Sign in to continue');
    try {
      const claims = await verifyAccessToken(token, this.config.jwt.secret);
      req.user = { id: claims.sub, roles: claims.roles, claims };
      return true;
    } catch {
      throw new UnauthorizedException('Sign in to continue');
    }
  }
}

/** The signed-in user, for handlers behind AuthGuard. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const user = ctx.switchToHttp().getRequest<Request>().user;
    if (!user) throw new Error('@CurrentUser() used without AuthGuard');
    return user;
  },
);
