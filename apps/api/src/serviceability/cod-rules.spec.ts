import { describe, expect, it } from 'vitest';

import { codLimitExceeded, isCodExcluded } from './cod-rules';

describe('isCodExcluded', () => {
  it('matches postal prefixes and whole region names, ignoring case and blanks', () => {
    expect(isCodExcluded(['744'], { postal: '744101' })).toBe(true);
    expect(isCodExcluded(['744'], { postal: '560001' })).toBe(false);
    expect(isCodExcluded(['560001'], { postal: '560001' })).toBe(true);
    expect(isCodExcluded(['fujairah'], { region: 'Fujairah' })).toBe(true);
    expect(isCodExcluded(['Fujairah'], { region: 'Dubai' })).toBe(false);
    expect(isCodExcluded(['', '  '], { postal: '744101' })).toBe(false);
    expect(isCodExcluded([], { region: 'Dubai' })).toBe(false);
  });
});

describe('codLimitExceeded', () => {
  it('only trips above the cap, and never without one', () => {
    expect(codLimitExceeded(1_000_000, 1_000_000)).toBe(false);
    expect(codLimitExceeded(1_000_000, 1_000_001)).toBe(true);
    expect(codLimitExceeded(null, 99_999_999)).toBe(false);
  });
});
