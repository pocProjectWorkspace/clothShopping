import { ForbiddenException, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { UsersRepository } from '../users/users.repository';
import { ROLES_KEY, isStaff } from './roles';
import type { StaffRole } from './roles';
import { TotpService } from './totp.service';

/**
 * Runs after AuthGuard. Re-reads roles from the database (a revoked role must bite before the
 * access token expires) and requires staff to have passed 2-step verification in this session.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly users: UsersRepository,
    private readonly totp: TotpService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required =
      this.reflector.getAllAndOverride<StaffRole[] | undefined>(ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    const req = context.switchToHttp().getRequest<Request>();
    const current = req.user;
    if (!current) throw new ForbiddenException(forbidden('Staff only'));
    const user = await this.users.findById(current.id);
    if (!user || user.status !== 'active' || !isStaff(user.roles)) {
      throw new ForbiddenException(forbidden('Staff only'));
    }
    if (required.length > 0 && !required.some((r) => user.roles.includes(r))) {
      throw new ForbiddenException(forbidden('Your role does not allow this'));
    }
    if (!current.claims.amr.includes('totp')) {
      const state = await this.totp.state(user.id);
      throw new ForbiddenException(
        forbidden(
          state === 'enabled' ? 'Verify with your authenticator app' : 'Set up 2-step verification',
          state === 'enabled' ? 'totp_required' : 'totp_enrolment_required',
        ),
      );
    }
    // Keep the fresh roles for the handler.
    current.roles = user.roles;
    return true;
  }
}

function forbidden(message: string, reason?: string) {
  return { statusCode: 403, error: 'Forbidden', message, ...(reason ? { reason } : {}) };
}
