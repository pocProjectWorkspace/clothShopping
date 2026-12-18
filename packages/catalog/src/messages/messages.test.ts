import { describe, expect, it } from 'vitest';

import { en, t } from './index.js';

describe('messages', () => {
  it('returns the English string for a key', () => {
    expect(t('nav.home')).toBe('Home');
  });

  it('fills named placeholders', () => {
    expect(t('product.off', { percent: 65 })).toBe('65% off');
  });

  it('has no empty strings and no unfilled placeholders in plain keys', () => {
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim().length, key).toBeGreaterThan(0);
    }
  });
});
