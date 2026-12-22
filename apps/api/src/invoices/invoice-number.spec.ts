import { describe, expect, it } from 'vitest';

import { financialYearLabel, formatInvoiceNumber } from './invoice-number';

describe('financialYearLabel', () => {
  it('rolls an April-start year over on 1 April', () => {
    expect(financialYearLabel(new Date('2026-03-31T23:59:59Z'), 4)).toBe('25-26');
    expect(financialYearLabel(new Date('2026-04-01T00:00:00Z'), 4)).toBe('26-27');
    expect(financialYearLabel(new Date('2026-12-22T10:00:00Z'), 4)).toBe('26-27');
  });

  it('uses the plain year for a calendar financial year', () => {
    expect(financialYearLabel(new Date('2026-12-22T10:00:00Z'), 1)).toBe('2026');
    expect(financialYearLabel(new Date('2027-01-01T00:00:00Z'), 1)).toBe('2027');
  });

  it('refuses a month outside 1..12', () => {
    expect(() => financialYearLabel(new Date(), 0)).toThrow(RangeError);
    expect(() => financialYearLabel(new Date(), 13)).toThrow(RangeError);
  });
});

describe('formatInvoiceNumber', () => {
  it('pads the sequence to six digits under the market and year', () => {
    expect(formatInvoiceNumber('IN', '26-27', 1)).toBe('IN/26-27/000001');
    expect(formatInvoiceNumber('AE', '2026', 1234567)).toBe('AE/2026/1234567');
  });
});
