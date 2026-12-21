import { describe, expect, it } from 'vitest';

import { FakeCourierProvider } from './fake-courier.provider';

describe('FakeCourierProvider', () => {
  const fake = new FakeCourierProvider();
  const base = { market: 'IN' as const, fallbackEtaDays: { min: 3, max: 5 } };

  it('serves most places with the market lead time and COD', async () => {
    expect(await fake.checkServiceability({ ...base, location: { postal: '560001' } })).toEqual({
      serviceable: true,
      codAvailable: true,
      etaDays: { min: 3, max: 5 },
      courier: 'fake',
    });
  });

  it('refuses keys ending in 000 and withholds COD from keys ending in 9', async () => {
    expect(
      (await fake.checkServiceability({ ...base, location: { postal: '110000' } })).serviceable,
    ).toBe(false);
    expect(
      (await fake.checkServiceability({ ...base, location: { postal: '560009' } })).codAvailable,
    ).toBe(false);
    expect(fake.calls).toHaveLength(3);
  });
});
