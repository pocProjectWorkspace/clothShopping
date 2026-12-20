import { describe, expect, it } from 'vitest';

import { addMoney, isMoney, money, multiplyMoney, subtractMoney, zero } from './money.js';

describe('money helpers', () => {
  it('builds money from an integer amount and currency', () => {
    expect(money(129900, 'INR')).toEqual({ amount: 129900, currency: 'INR' });
    expect(() => money(1.5, 'INR')).toThrow();
    expect(zero('AED')).toEqual({ amount: 0, currency: 'AED' });
  });

  it('adds and subtracts in the same currency only', () => {
    expect(addMoney(money(100, 'INR'), money(250, 'INR'))).toEqual(money(350, 'INR'));
    expect(subtractMoney(money(100, 'INR'), money(250, 'INR'))).toEqual(money(-150, 'INR'));
    expect(() => addMoney(money(1, 'INR'), money(1, 'AED'))).toThrow(/currency/i);
  });

  it('multiplies by an integer quantity', () => {
    expect(multiplyMoney(money(34900, 'INR'), 3)).toEqual(money(104700, 'INR'));
    expect(() => multiplyMoney(money(34900, 'INR'), 1.5)).toThrow();
  });

  it('recognises money shapes', () => {
    expect(isMoney({ amount: 1, currency: 'AED' })).toBe(true);
    expect(isMoney({ amount: 1.2, currency: 'AED' })).toBe(false);
    expect(isMoney({ amount: 1, currency: 'USD' })).toBe(false);
  });
});
