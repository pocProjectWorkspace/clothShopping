import { describe, expect, it } from 'vitest';

import { uuidv7 } from './uuid';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uuidv7', () => {
  it('produces RFC 9562 version 7 ids', () => {
    for (let i = 0; i < 50; i++) expect(uuidv7()).toMatch(UUID_V7);
  });

  it('is unique and sorts by creation time', () => {
    const earlier = uuidv7(new Date('2026-01-01T00:00:00Z'));
    const later = uuidv7(new Date('2026-01-01T00:00:01Z'));
    expect(earlier < later).toBe(true);
    const ids = new Set(Array.from({ length: 1000 }, () => uuidv7()));
    expect(ids.size).toBe(1000);
  });
});
