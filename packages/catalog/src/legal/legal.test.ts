import { describe, expect, it } from 'vitest';

import { LEGAL_DOCUMENTS, legalDocument, privacyPolicyVersion } from './index.js';

describe('legal documents', () => {
  it('has a privacy policy, terms and returns policy for each market, each versioned', () => {
    for (const market of ['IN', 'AE'] as const) {
      for (const kind of LEGAL_DOCUMENTS) {
        const doc = legalDocument(market, kind);
        expect(doc.title.length).toBeGreaterThan(3);
        expect(doc.version).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(doc.sections.length).toBeGreaterThan(2);
        for (const s of doc.sections) {
          expect(s.heading.length).toBeGreaterThan(2);
          expect(s.paragraphs.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("speaks each market's law, tax and return window", () => {
    const text = (market: 'IN' | 'AE', kind: 'privacy' | 'terms' | 'returns') =>
      legalDocument(market, kind)
        .sections.flatMap((s) => s.paragraphs)
        .join(' ');
    expect(text('IN', 'privacy')).toContain('Digital Personal Data Protection Act');
    expect(text('AE', 'privacy')).toContain('Personal Data Protection Law');
    expect(text('IN', 'terms')).toContain('GST');
    expect(text('AE', 'terms')).toContain('VAT');
    expect(text('IN', 'returns')).toContain('7 days');
    expect(text('AE', 'returns')).toContain('7 days');
    expect(privacyPolicyVersion('IN')).toBe(legalDocument('IN', 'privacy').version);
  });
});
