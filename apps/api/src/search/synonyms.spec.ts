import { describe, expect, it } from 'vitest';

import { SYNONYM_GROUPS, synonymRules } from './synonyms';

describe('clothing synonyms', () => {
  it('covers the Indian and Gulf terms from SRCH-1', () => {
    const groups = SYNONYM_GROUPS.map((g) => g.map((t) => t.toLowerCase()));
    expect(groups.some((g) => g.includes('kurta') && g.includes('kurti'))).toBe(true);
    expect(groups.some((g) => g.includes('abaya'))).toBe(true);
    expect(groups.some((g) => g.includes('kandura') && g.includes('thobe'))).toBe(true);
  });

  it('lists each term once, so a word never expands into two groups', () => {
    const all = SYNONYM_GROUPS.flat().map((t) => t.toLowerCase());
    expect(new Set(all).size).toBe(all.length);
  });

  it('renders Solr-style rules that OpenSearch accepts inline', () => {
    const rules = synonymRules();
    expect(rules.find((r) => r.startsWith('kurta, kurti'))).toBeDefined();
    for (const rule of rules) expect(rule).toMatch(/^[a-z0-9 -]+(, [a-z0-9 -]+)+$/);
  });
});
