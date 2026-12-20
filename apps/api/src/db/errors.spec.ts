import { describe, expect, it } from 'vitest';

import { isCheckViolation, isUniqueViolation } from './errors';

describe('postgres error helpers', () => {
  it('reads the SQLSTATE from a wrapped driver error', () => {
    const wrapped = new Error('Failed query', {
      cause: Object.assign(new Error('dup'), { code: '23505' }),
    });
    expect(isUniqueViolation(wrapped)).toBe(true);
    expect(isCheckViolation(wrapped)).toBe(false);
    expect(isCheckViolation(Object.assign(new Error('chk'), { code: '23514' }))).toBe(true);
  });

  it('is false for anything else', () => {
    expect(isUniqueViolation(new Error('plain'))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation({ code: 'ECONNREFUSED' })).toBe(false);
  });
});
