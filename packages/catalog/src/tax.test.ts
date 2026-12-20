import { describe, expect, it } from 'vitest';

import { markets } from './markets.js';
import { splitInclusive, taxOnExclusive, taxRateBp, taxTotal } from './tax.js';

describe('splitInclusive', () => {
  it('extracts 5% VAT from an inclusive AED price', () => {
    // AED 105.00 inclusive = 100.00 + 5.00 VAT
    expect(splitInclusive(10500, 500)).toEqual({ taxable: 10000, tax: 500 });
  });

  it('rounds half up to the minor unit and keeps taxable + tax equal to the price', () => {
    // 12900 fils at 5%: tax = 12900 * 5 / 105 = 614.28 -> 614
    expect(splitInclusive(12900, 500)).toEqual({ taxable: 12286, tax: 614 });
    // 34900 paise at 5% GST: 34900 * 5 / 105 = 1661.9 -> 1662
    expect(splitInclusive(34900, 500)).toEqual({ taxable: 33238, tax: 1662 });
    // 12% GST on 149900 paise: 149900 * 12 / 112 = 16060.7 -> 16061
    expect(splitInclusive(149900, 1200)).toEqual({ taxable: 133839, tax: 16061 });
  });

  it('is zero tax at a zero rate and rejects bad input', () => {
    expect(splitInclusive(1000, 0)).toEqual({ taxable: 1000, tax: 0 });
    expect(() => splitInclusive(10.5, 500)).toThrow();
    expect(() => splitInclusive(1000, -1)).toThrow();
  });
});

describe('taxOnExclusive', () => {
  it('adds tax on top of an exclusive amount, rounded half up', () => {
    expect(taxOnExclusive(10000, 500)).toBe(500);
    expect(taxOnExclusive(33333, 500)).toBe(1667);
  });
});

describe('taxRateBp', () => {
  it('charges 5% GST on garments at or under the slab and 12% above it', () => {
    expect(taxRateBp(markets.IN, 100000)).toBe(500);
    expect(taxRateBp(markets.IN, 99900)).toBe(500);
    expect(taxRateBp(markets.IN, 100100)).toBe(1200);
    expect(taxRateBp(markets.IN, 249900)).toBe(1200);
  });

  it('charges a flat 5% VAT in the UAE at any price', () => {
    expect(taxRateBp(markets.AE, 4900)).toBe(500);
    expect(taxRateBp(markets.AE, 5490000)).toBe(500);
  });
});

describe('taxTotal', () => {
  it('sums tax per line using each line’s own rate', () => {
    const result = taxTotal(
      [
        { unitPrice: 34900, quantity: 2 }, // 5% slab: 2 * 1662
        { unitPrice: 149900, quantity: 1 }, // 12% slab: 16061
      ],
      markets.IN,
    );
    expect(result.lines).toEqual([
      { rateBp: 500, taxable: 66476, tax: 3324 },
      { rateBp: 1200, taxable: 133839, tax: 16061 },
    ]);
    expect(result.taxTotal).toBe(19385);
    expect(result.currency).toBe('INR');
  });
});
