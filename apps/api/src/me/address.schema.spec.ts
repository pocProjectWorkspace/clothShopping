import { markets } from '@kapda/catalog';
import { describe, expect, it } from 'vitest';

import { addressSchemaFor } from './address.schema';

const base = { name: 'Asha', phone: '+919876543210', line1: '12 MG Road', city: 'Bengaluru' };

describe('addressSchemaFor', () => {
  it('India: requires a six-digit PIN and a known state', () => {
    const schema = addressSchemaFor(markets.IN.address);
    expect(schema.safeParse({ ...base, region: 'Karnataka', postalCode: '560001' }).success).toBe(
      true,
    );
    const noPin = schema.safeParse({ ...base, region: 'Karnataka' });
    expect(noPin.success).toBe(false);
    expect(noPin.error?.issues.map((i) => i.path[0])).toContain('postalCode');
    expect(schema.safeParse({ ...base, region: 'Karnataka', postalCode: '56001' }).success).toBe(
      false,
    );
    expect(schema.safeParse({ ...base, region: 'Atlantis', postalCode: '560001' }).success).toBe(
      false,
    );
  });

  it('UAE: requires an emirate and an area, and takes no postal code', () => {
    const schema = addressSchemaFor(markets.AE.address);
    const ok = schema.safeParse({
      ...base,
      phone: '+971501234567',
      region: 'Dubai',
      area: 'Al Barsha',
    });
    expect(ok.success).toBe(true);
    const noArea = schema.safeParse({ ...base, phone: '+971501234567', region: 'Dubai' });
    expect(noArea.success).toBe(false);
    expect(noArea.error?.issues.map((i) => i.path[0])).toContain('area');
    expect(schema.safeParse({ ...base, region: 'Paris', area: 'x' }).success).toBe(false);
    const withPin = schema.safeParse({
      ...base,
      region: 'Dubai',
      area: 'Al Barsha',
      postalCode: '12345',
    });
    expect(withPin.success).toBe(true);
    expect(withPin.data?.postalCode).toBeUndefined();
  });

  it('trims strings and rejects an empty name or line1', () => {
    const schema = addressSchemaFor(markets.IN.address);
    const parsed = schema.safeParse({
      ...base,
      name: '  Asha ',
      region: 'Karnataka',
      postalCode: '560001',
    });
    expect(parsed.data?.name).toBe('Asha');
    expect(
      schema.safeParse({ ...base, line1: ' ', region: 'Karnataka', postalCode: '560001' }).success,
    ).toBe(false);
  });
});
