import { describe, expect, it } from 'vitest';

import { addressSummary, codState, onlinePaymentHint, safeNextPath } from './checkout.logic';

const place = {
  market: 'IN' as const,
  location: { postal: '560001' },
  serviceable: true,
  codAvailable: true,
  codMaxOrderValue: 1_000_000,
  etaDays: { min: 3, max: 5 },
  deliveryWindow: { from: '2026-12-25', to: '2026-12-27' },
  courier: 'fake',
};

describe('addressSummary', () => {
  it('joins the parts that are present', () => {
    expect(
      addressSummary({
        name: 'Asha',
        phone: '+919876543210',
        line1: '12 MG Road',
        line2: null,
        area: 'Indiranagar',
        city: 'Bengaluru',
        region: 'Karnataka',
        postalCode: '560001',
      }),
    ).toBe('12 MG Road, Indiranagar, Bengaluru, Karnataka, 560001');
  });
});

describe('codState', () => {
  it('offers cash on delivery when the courier and the cap allow it', () => {
    expect(codState(place, 50_000)).toEqual({ ok: true });
    expect(codState(place, 1_000_000)).toEqual({ ok: true });
  });
  it('names the cap when the order is too large', () => {
    expect(codState(place, 1_000_001)).toEqual({ ok: false, reason: 'limit', max: 1_000_000 });
  });
  it('blames the location when the courier or the market say no, or nothing is known yet', () => {
    expect(codState({ ...place, codAvailable: false }, 1)).toMatchObject({ reason: 'location' });
    expect(codState(null, 1)).toMatchObject({ ok: false, reason: 'location' });
  });
});

describe('safeNextPath', () => {
  it('keeps same-site paths and drops anything else', () => {
    expect(safeNextPath('/checkout')).toBe('/checkout');
    expect(safeNextPath('//evil.example')).toBe('/account');
    expect(safeNextPath('https://evil.example')).toBe('/account');
    expect(safeNextPath(undefined, '/bag')).toBe('/bag');
  });
});

describe('onlinePaymentHint', () => {
  it('names the market’s online methods in a sentence', () => {
    expect(onlinePaymentHint(['upi', 'cards', 'netbanking', 'wallets', 'emi'])).toBe(
      'UPI, cards, net banking, wallets and EMI',
    );
    expect(onlinePaymentHint(['cards', 'apple_pay', 'google_pay'])).toBe(
      'Cards, Apple Pay and Google Pay',
    );
    expect(onlinePaymentHint(['cards'])).toBe('Cards');
  });
});
