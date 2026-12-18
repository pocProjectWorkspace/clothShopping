import { describe, expect, it } from 'vitest';

import { formatMoney } from './money.js';

describe('formatMoney', () => {
  it('formats INR with Indian grouping and no paise when whole', () => {
    expect(formatMoney(129900, 'INR')).toBe('₹1,299');
    expect(formatMoney(1234567800, 'INR')).toBe('₹1,23,45,678');
  });

  it('shows paise only when present', () => {
    expect(formatMoney(129950, 'INR')).toBe('₹1,299.50');
    expect(formatMoney(5, 'INR')).toBe('₹0.05');
  });

  it('formats AED with the code and two decimals', () => {
    expect(formatMoney(12900, 'AED')).toBe('AED 129.00');
    expect(formatMoney(123456, 'AED')).toBe('AED 1,234.56');
  });

  it('formats negative amounts with a leading minus', () => {
    expect(formatMoney(-5000, 'INR')).toBe('-₹50');
    expect(formatMoney(-5000, 'AED')).toBe('-AED 50.00');
  });

  it('rejects non-integer amounts', () => {
    expect(() => formatMoney(10.5, 'INR')).toThrow();
  });
});
