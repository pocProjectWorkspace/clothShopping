export const STAFF_ROLES = ['admin', 'catalogue', 'warehouse', 'support', 'finance'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export interface NavSection {
  key: string;
  href: string;
  /** Roles that see the section. The API checks roles again on every route. */
  roles: readonly StaffRole[];
}

const ALL = STAFF_ROLES;

/** The console's sections (docs/05 Admin row), in sidebar order. */
export const SECTIONS: readonly NavSection[] = [
  { key: 'dashboard', href: '/', roles: ALL },
  { key: 'products', href: '/products', roles: ['catalogue', 'admin'] },
  { key: 'inventory', href: '/inventory', roles: ['warehouse', 'admin'] },
  { key: 'orders', href: '/orders', roles: ['support', 'admin'] },
  { key: 'warehouse', href: '/warehouse', roles: ['warehouse', 'admin'] },
  { key: 'returns', href: '/returns', roles: ['support', 'warehouse', 'admin'] },
  { key: 'refunds', href: '/refunds', roles: ['finance', 'support', 'admin'] },
  { key: 'cms', href: '/cms', roles: ['catalogue', 'admin'] },
  { key: 'coupons', href: '/coupons', roles: ['admin'] },
  { key: 'reports', href: '/reports', roles: ['finance', 'warehouse', 'admin'] },
  { key: 'staff', href: '/staff', roles: ['admin'] },
  { key: 'audit', href: '/audit', roles: ['admin'] },
];

export function isStaff(roles: readonly string[]): boolean {
  return roles.some((r) => (STAFF_ROLES as readonly string[]).includes(r));
}

/** Sections a staff member with these roles sees, in sidebar order. */
export function sectionsFor(roles: readonly string[]): NavSection[] {
  return SECTIONS.filter((s) => s.roles.some((r) => roles.includes(r)));
}

/** The section a path belongs to: `/returns/abc` → returns. */
export function sectionForPath(pathname: string): NavSection | undefined {
  const first = `/${pathname.split('/')[1] ?? ''}`;
  return SECTIONS.find((s) => (s.href === '/' ? first === '/' : s.href === first));
}
