import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { t } from '@kapda/catalog';
import type { PublicUserView } from '@kapda/catalog';
import { and, eq, isNull, ne } from 'drizzle-orm';

import { AuditService } from '../audit/audit.service';
import { publicUser } from '../auth/auth.controller';
import { normalisePhone } from '../auth/phone';
import type { StaffRole } from '../auth/roles';
import { APP_CONFIG } from '../config/config';
import type { AppConfig } from '../config/config';
import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { refreshTokens, userRoles, users } from '../db/schema';
import type { MarketRecord } from '../market/market.types';
import { SMS_PROVIDERS } from '../sms/sms.provider';
import type { SmsProviders } from '../sms/sms.provider';
import { UsersRepository } from '../users/users.repository';

export interface StaffActor {
  id: string;
  ip?: string | undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Staff invites and role changes (ADM-2, T5.10). Every change lands an audit row on the person. */
@Injectable()
export class StaffService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(SMS_PROVIDERS) private readonly sms: SmsProviders,
    private readonly users: UsersRepository,
    private readonly audit: AuditService,
  ) {}

  /**
   * Gives a phone number console roles, creating the account if the person has never shopped
   * here, and tells them by SMS where to sign in. Inviting someone again adds roles.
   */
  async invite(
    market: MarketRecord,
    input: { phone: string; name?: string | undefined; roles: StaffRole[] },
    actor: StaffActor,
  ): Promise<PublicUserView> {
    const phone = normalisePhone(input.phone, market.dialCode);
    if (!phone)
      throw new BadRequestException({ message: 'Not a phone number', reason: 'invalid_phone' });
    const user =
      (await this.users.findByPhone(phone)) ??
      (await this.users
        .create({ phone, name: input.name })
        .catch(() => this.users.findByPhone(phone)));
    if (!user) throw new BadRequestException('Could not create the account');
    const before = staffRolesOf(user.roles);
    const after = [...new Set([...before, ...input.roles])];
    await this.db.transaction(async (tx) => {
      await tx
        .insert(userRoles)
        .values(input.roles.map((role) => ({ userId: user.id, role })))
        .onConflictDoNothing();
      if (input.name && !user.name) {
        await tx
          .update(users)
          .set({ name: input.name, updatedAt: new Date() })
          .where(eq(users.id, user.id));
      }
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'staff.invite',
          entity: 'user',
          entityId: user.id,
          before: { roles: before },
          after: { roles: after },
          ip: actor.ip,
        },
        tx,
      );
    });
    await this.sms.for(market.code).send({
      to: phone,
      market: market.code,
      body: t('sms.staffInvite', {
        brand: t('brand.name'),
        roles: input.roles.join(', '),
        url: this.config.notifications.adminUrl,
      }),
    });
    return publicUser((await this.users.findById(user.id))!);
  }

  /**
   * Replaces a person's staff roles; an empty list removes console access. Roles travel in the
   * access token, so every session of theirs is revoked and the new roles apply at the next
   * sign-in, within the token's lifetime. An admin cannot take away their own admin role.
   */
  async setRoles(id: string, roles: StaffRole[], actor: StaffActor): Promise<PublicUserView> {
    if (!UUID.test(id)) throw new NotFoundException('Staff member not found');
    const user = await this.users.findById(id);
    if (!user) throw new NotFoundException('Staff member not found');
    if (user.id === actor.id && !roles.includes('admin')) {
      throw new ConflictException({
        message: 'You cannot take away your own admin role',
        reason: 'cannot_demote_self',
      });
    }
    const before = staffRolesOf(user.roles);
    await this.db.transaction(async (tx) => {
      await tx
        .delete(userRoles)
        .where(and(eq(userRoles.userId, id), ne(userRoles.role, 'shopper')));
      if (roles.length > 0) {
        await tx
          .insert(userRoles)
          .values(roles.map((role) => ({ userId: id, role })))
          .onConflictDoNothing();
      }
      await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.userId, id), isNull(refreshTokens.revokedAt)));
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'staff.roles',
          entity: 'user',
          entityId: id,
          before: { roles: before },
          after: { roles },
          ip: actor.ip,
        },
        tx,
      );
    });
    return publicUser((await this.users.findById(id))!);
  }
}

function staffRolesOf(roles: readonly string[]): StaffRole[] {
  return roles.filter((r): r is StaffRole => r !== 'shopper');
}
