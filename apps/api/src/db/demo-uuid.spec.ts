import { describe, expect, it } from 'vitest';

import { demoUuid } from './demo-uuid';

describe('demoUuid', () => {
  it('maps a demo id to the same valid UUID every time, and different ids to different UUIDs', () => {
    const a = demoUuid('prod-01');
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(demoUuid('prod-01')).toBe(a);
    expect(demoUuid('prod-02')).not.toBe(a);
    expect(demoUuid('prod-01-v1')).not.toBe(a);
  });
});
