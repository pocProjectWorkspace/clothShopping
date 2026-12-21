import { describe, expect, it } from 'vitest';

import { deliveryWindow, resolveLocation } from './serviceability.logic';

const inRules = {
  regionLabel: 'State',
  regions: ['Delhi', 'Karnataka'],
  areaRequired: false,
  postalCode: { required: true as const, label: 'PIN code', pattern: '^[1-9][0-9]{5}$' },
};
const aeRules = {
  regionLabel: 'Emirate',
  regions: ['Dubai', 'Abu Dhabi'],
  areaRequired: true,
  postalCode: { required: false as const },
};

describe('resolveLocation', () => {
  it('needs a postal code matching the market pattern where the market uses them', () => {
    expect(resolveLocation(inRules, { postal: ' 560001 ' })).toEqual({
      ok: true,
      location: { postal: '560001' },
    });
    expect(resolveLocation(inRules, { postal: '05600' })).toMatchObject({ ok: false });
    expect(resolveLocation(inRules, { region: 'Delhi' })).toMatchObject({ ok: false });
  });

  it('needs a known region, matched case-insensitively, where there are no postal codes', () => {
    expect(resolveLocation(aeRules, { region: 'abu dhabi' })).toEqual({
      ok: true,
      location: { region: 'Abu Dhabi' },
    });
    expect(resolveLocation(aeRules, { region: 'Sharjah' })).toMatchObject({ ok: false });
    expect(resolveLocation(aeRules, { postal: '12345' })).toMatchObject({ ok: false });
  });
});

describe('deliveryWindow', () => {
  it('counts calendar days from today in the market timezone-free date', () => {
    const now = new Date('2026-12-21T23:30:00Z');
    expect(deliveryWindow(now, { min: 2, max: 4 })).toEqual({
      from: '2026-12-23',
      to: '2026-12-25',
    });
  });
});
