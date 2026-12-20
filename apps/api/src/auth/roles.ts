import { SetMetadata } from '@nestjs/common';

import { USER_ROLES } from '../db/schema';
import type { UserRole } from '../db/schema';

export type StaffRole = Exclude<UserRole, 'shopper'>;
export const STAFF_ROLES: readonly StaffRole[] = USER_ROLES.filter(
  (r): r is StaffRole => r !== 'shopper',
);

export const ROLES_KEY = 'kapda:roles';

/** Which staff roles may call a handler. With no arguments, any staff role will do. */
export const Roles = (...roles: StaffRole[]) => SetMetadata(ROLES_KEY, roles);

export function isStaff(roles: readonly string[]): boolean {
  return roles.some((r) => (STAFF_ROLES as readonly string[]).includes(r));
}
