import { describe, expect, it } from 'vitest';

import { resolveMarket } from './market';

describe('resolveMarket', () => {
  it('reads a known market code from the build-time variable', () => {
    expect(resolveMarket('AE')).toBe('AE');
    expect(resolveMarket('IN')).toBe('IN');
  });

  it('falls back to India when the variable is missing or unknown', () => {
    expect(resolveMarket(undefined)).toBe('IN');
    expect(resolveMarket('')).toBe('IN');
    expect(resolveMarket('US')).toBe('IN');
  });
});
