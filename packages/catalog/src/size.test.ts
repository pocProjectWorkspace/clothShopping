import { describe, expect, it } from 'vitest';

import { cmToInches, sizeValue } from './size';

describe('size chart units', () => {
  it('converts centimetres to inches to the nearest half inch', () => {
    expect(cmToInches(86)).toBe(34); // 33.86
    expect(cmToInches(91)).toBe(36); // 35.83
    expect(cmToInches(70)).toBe(27.5); // 27.56
    expect(cmToInches(104)).toBe(41); // 40.94
    expect(cmToInches(0)).toBe(0);
  });

  it('formats a chart value in the chosen unit', () => {
    expect(sizeValue(86, 'cm')).toBe('86');
    expect(sizeValue(86, 'in')).toBe('34');
    expect(sizeValue(70, 'in')).toBe('27.5');
  });
});
