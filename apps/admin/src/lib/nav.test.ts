import { describe, expect, it } from 'vitest';

import { SECTIONS, isStaff, sectionForPath, sectionsFor } from './nav';

describe('navigation by role', () => {
  it('shows an admin everything', () => {
    expect(sectionsFor(['admin'])).toEqual(SECTIONS);
  });

  it('shows finance only the dashboard, refunds and reports', () => {
    expect(sectionsFor(['finance']).map((s) => s.key)).toEqual(['dashboard', 'refunds', 'reports']);
  });

  it('shows the warehouse its queue, inventory, returns and the stock reports', () => {
    expect(sectionsFor(['warehouse']).map((s) => s.key)).toEqual([
      'dashboard',
      'inventory',
      'warehouse',
      'returns',
      'reports',
    ]);
  });

  it('shows a shopper nothing and does not count them as staff', () => {
    expect(sectionsFor(['shopper'])).toEqual([]);
    expect(isStaff(['shopper'])).toBe(false);
    expect(isStaff(['shopper', 'support'])).toBe(true);
  });

  it('finds the section of a nested path', () => {
    expect(sectionForPath('/returns/abc')?.key).toBe('returns');
    expect(sectionForPath('/')?.key).toBe('dashboard');
    expect(sectionForPath('/nowhere')).toBeUndefined();
  });
});
