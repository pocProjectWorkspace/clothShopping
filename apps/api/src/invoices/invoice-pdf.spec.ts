import { describe, expect, it } from 'vitest';

import { renderInvoicePdf } from './invoice-pdf';

/** PDFKit writes text as hex glyph strings; decode them to see what the page says. */
function pdfText(pdf: Buffer): string {
  const src = pdf.toString('latin1');
  return [...src.matchAll(/<([0-9a-fA-F]+)>/g)]
    .map((m) => Buffer.from(m[1]!, 'hex').toString('latin1'))
    .join('');
}

describe('renderInvoicePdf', () => {
  it('renders a PDF carrying the number, tax id, lines and total', async () => {
    const pdf = await renderInvoicePdf({
      number: 'IN/26-27/000042',
      kind: 'invoice',
      issuedAt: new Date('2026-12-22T10:00:00Z'),
      market: 'IN',
      currency: 'INR',
      storeName: 'kapda',
      storeTaxId: '29ABCDE1234F1Z5',
      taxName: 'GST',
      orderNumber: 'IN-0000042',
      placedAt: new Date('2026-12-22T09:00:00Z'),
      paymentMethod: 'cod',
      billTo: { name: 'Asha', lines: ['12 MG Road', 'Bengaluru, Karnataka 560001'] },
      lines: [
        {
          title: 'Mustard kurta set',
          size: 'M',
          colour: 'Mustard',
          quantity: 2,
          unitPrice: 34900,
          taxRateBp: 500,
          taxAmount: 3324,
        },
      ],
      totals: {
        subtotal: 69800,
        couponDiscount: 5000,
        deliveryFee: 0,
        taxTotal: 3324,
        total: 64800,
      },
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const text = pdfText(pdf);
    expect(text).toContain('IN/26-27/000042');
    expect(text).toContain('29ABCDE1234F1Z5');
    expect(text).toContain('Mustard kurta set');
    expect(text).toContain('Tax invoice');
  });

  it('says the tax id is pending when the store has none yet', async () => {
    const pdf = await renderInvoicePdf({
      number: 'AE/2026/000001',
      kind: 'invoice',
      issuedAt: new Date(),
      market: 'AE',
      currency: 'AED',
      storeName: 'kapda',
      storeTaxId: null,
      taxName: 'VAT',
      orderNumber: 'AE-0000001',
      placedAt: new Date(),
      paymentMethod: 'online',
      billTo: { name: 'Noor', lines: ['Al Barsha', 'Dubai'] },
      lines: [],
      totals: { subtotal: 0, couponDiscount: 0, deliveryFee: 1500, taxTotal: 71, total: 1500 },
    });
    expect(pdfText(pdf)).toContain('pending');
  });
});
