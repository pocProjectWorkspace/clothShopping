import { describe, expect, it } from 'vitest';

import { normalisePhone } from './phone';

describe('normalisePhone', () => {
  it('accepts a national number and prefixes the market dial code', () => {
    expect(normalisePhone('98765 43210', '+91')).toBe('+919876543210');
    expect(normalisePhone('050 123 4567', '+971')).toBe('+971501234567');
    expect(normalisePhone('0501234567', '+971')).toBe('+971501234567');
  });

  it('accepts E.164 and common international prefixes as typed', () => {
    expect(normalisePhone('+91 98765-43210', '+91')).toBe('+919876543210');
    expect(normalisePhone('0091 9876543210', '+91')).toBe('+919876543210');
    expect(normalisePhone('+971501234567', '+91')).toBe('+971501234567');
  });

  it('returns null for anything that is not a plausible mobile number', () => {
    expect(normalisePhone('12345', '+91')).toBeNull();
    expect(normalisePhone('not a phone', '+91')).toBeNull();
    expect(normalisePhone('+91 98765 43210 99999', '+91')).toBeNull();
    expect(normalisePhone('', '+91')).toBeNull();
  });
});
