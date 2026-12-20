import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, ne } from 'drizzle-orm';

import { DRIZZLE } from '../db/db.module';
import type { Db } from '../db/db.module';
import { addresses, consents, refreshTokens, userRoles, userTotp, users } from '../db/schema';
import type { UserRole, UserRow } from '../db/schema';
import { uuidv7 } from '../db/uuid';

export interface User extends UserRow {
  roles: UserRole[];
}

@Injectable()
export class UsersRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /** Creates a user with the shopper role. The phone must be E.164. */
  async create(input: { phone: string; name?: string | undefined }): Promise<User> {
    return this.db.transaction(async (tx) => {
      const id = uuidv7();
      const [row] = await tx
        .insert(users)
        .values({ id, phone: input.phone, name: input.name ?? null })
        .returning();
      await tx.insert(userRoles).values({ userId: id, role: 'shopper' });
      return { ...row!, roles: ['shopper'] };
    });
  }

  findById(id: string): Promise<User | null> {
    return this.findOne(eq(users.id, id));
  }

  findByPhone(phone: string): Promise<User | null> {
    return this.findOne(eq(users.phone, phone));
  }

  async grantRole(userId: string, role: UserRole): Promise<void> {
    await this.db.insert(userRoles).values({ userId, role }).onConflictDoNothing();
  }

  async revokeRole(userId: string, role: UserRole): Promise<void> {
    await this.db
      .delete(userRoles)
      .where(and(eq(userRoles.userId, userId), eq(userRoles.role, role)));
  }

  /** Every user holding at least one staff role, with all their roles. */
  async listStaff(): Promise<User[]> {
    const staffIds = await this.db
      .selectDistinct({ userId: userRoles.userId })
      .from(userRoles)
      .where(ne(userRoles.role, 'shopper'));
    const ids = staffIds.map((r) => r.userId);
    if (ids.length === 0) return [];
    const rows = await this.db
      .select()
      .from(users)
      .where(inArray(users.id, ids))
      .orderBy(users.createdAt);
    const roles = await this.db.select().from(userRoles).where(inArray(userRoles.userId, ids));
    return rows.map((row) => ({
      ...row,
      roles: roles.filter((r) => r.userId === row.id).map((r) => r.role),
    }));
  }

  /**
   * Privacy deletion: personal data goes, the row stays (status deleted, no phone) so order
   * history can point at it. Sessions, roles, addresses, consents and 2-step secrets are removed.
   */
  async anonymise(userId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(refreshTokens).where(eq(refreshTokens.userId, userId));
      await tx.delete(addresses).where(eq(addresses.userId, userId));
      await tx.delete(consents).where(eq(consents.userId, userId));
      await tx.delete(userTotp).where(eq(userTotp.userId, userId));
      await tx.delete(userRoles).where(eq(userRoles.userId, userId));
      await tx
        .update(users)
        .set({ phone: null, name: null, email: null, status: 'deleted', updatedAt: new Date() })
        .where(eq(users.id, userId));
    });
  }

  /** Removes the user and, through cascades, roles, tokens, addresses and consents. T2.5 anonymises orders first. */
  async deleteHard(userId: string): Promise<void> {
    await this.db.delete(users).where(eq(users.id, userId));
  }

  private async findOne(where: ReturnType<typeof eq>): Promise<User | null> {
    const rows = await this.db.select().from(users).where(where).limit(1);
    const row = rows[0];
    if (!row) return null;
    const roles = await this.db
      .select({ role: userRoles.role })
      .from(userRoles)
      .where(eq(userRoles.userId, row.id));
    return { ...row, roles: roles.map((r) => r.role) };
  }
}
