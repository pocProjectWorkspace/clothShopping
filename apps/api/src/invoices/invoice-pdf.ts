import { formatMoney, t } from '@kapda/catalog';
import type { Currency, MarketCode } from '@kapda/catalog';
import PDFDocument from 'pdfkit';

export interface InvoiceLine {
  title: string;
  size: string;
  colour: string;
  quantity: number;
  /** Tax-inclusive unit price, minor units. */
  unitPrice: number;
  taxRateBp: number;
  taxAmount: number;
}

export interface InvoiceDocument {
  number: string;
  kind: 'invoice' | 'credit_note';
  issuedAt: Date;
  market: MarketCode;
  currency: Currency;
  storeName: string;
  /** GSTIN or TRN; null until the client's registration is confirmed. */
  storeTaxId: string | null;
  taxName: string;
  orderNumber: string;
  placedAt: Date;
  paymentMethod: 'cod' | 'online';
  billTo: { name: string; lines: string[] };
  lines: InvoiceLine[];
  totals: {
    subtotal: number;
    couponDiscount: number;
    deliveryFee: number;
    taxTotal: number;
    total: number;
  };
}

const PAGE = { width: 595.28, margin: 48 };
const COLUMNS = { item: 48, qty: 330, unit: 380, tax: 450, amount: 510 };

const date = (d: Date) => d.toISOString().slice(0, 10);

/** Renders a one-page A4 tax invoice. Text comes from the shared English messages. */
export async function renderInvoicePdf(doc: InvoiceDocument): Promise<Buffer> {
  const pdf = new PDFDocument({ size: 'A4', margin: PAGE.margin, compress: false });
  const chunks: Buffer[] = [];
  pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });
  const money = (amount: number) => formatMoney(amount, doc.currency);

  pdf.font('Helvetica-Bold').fontSize(18).text(doc.storeName);
  pdf
    .font('Helvetica')
    .fontSize(10)
    .text(doc.storeTaxId ? `${doc.taxName}: ${doc.storeTaxId}` : t('invoice.taxIdPending'));
  pdf.moveDown();
  pdf
    .font('Helvetica-Bold')
    .fontSize(14)
    .text(doc.kind === 'invoice' ? t('invoice.title') : t('invoice.creditNoteTitle'));
  pdf.font('Helvetica').fontSize(10);
  pdf.text(`${t('invoice.number')}: ${doc.number}`);
  pdf.text(`${t('invoice.date')}: ${date(doc.issuedAt)}`);
  pdf.text(`${t('invoice.order')}: ${doc.orderNumber} (${date(doc.placedAt)})`);
  pdf.text(
    `${t('invoice.payment')}: ${doc.paymentMethod === 'cod' ? t('invoice.paymentCod') : t('invoice.paymentOnline')}`,
  );
  pdf.moveDown();
  pdf.font('Helvetica-Bold').text(t('invoice.billTo'));
  pdf.font('Helvetica').text(doc.billTo.name);
  for (const line of doc.billTo.lines) pdf.text(line);
  pdf.moveDown();

  const headerY = pdf.y;
  pdf.font('Helvetica-Bold');
  pdf.text(t('invoice.colItem'), COLUMNS.item, headerY);
  pdf.text(t('invoice.colQty'), COLUMNS.qty, headerY, { width: 40, align: 'right' });
  pdf.text(t('invoice.colUnit'), COLUMNS.unit, headerY, { width: 60, align: 'right' });
  pdf.text(t('invoice.colTax'), COLUMNS.tax, headerY, { width: 50, align: 'right' });
  pdf.text(t('invoice.colAmount'), COLUMNS.amount, headerY, { width: 40, align: 'right' });
  pdf.moveDown(0.5);
  pdf
    .moveTo(PAGE.margin, pdf.y)
    .lineTo(PAGE.width - PAGE.margin, pdf.y)
    .stroke();
  pdf.moveDown(0.5);
  pdf.font('Helvetica');
  for (const line of doc.lines) {
    const y = pdf.y;
    pdf.text(`${line.title} · ${line.size} · ${line.colour}`, COLUMNS.item, y, { width: 270 });
    const rowBottom = pdf.y;
    pdf.text(String(line.quantity), COLUMNS.qty, y, { width: 40, align: 'right' });
    pdf.text(money(line.unitPrice), COLUMNS.unit, y, { width: 60, align: 'right' });
    pdf.text(`${(line.taxRateBp / 100).toFixed(line.taxRateBp % 100 ? 2 : 0)}%`, COLUMNS.tax, y, {
      width: 50,
      align: 'right',
    });
    pdf.text(money(line.unitPrice * line.quantity), COLUMNS.amount, y, {
      width: 40,
      align: 'right',
    });
    pdf.y = Math.max(rowBottom, pdf.y);
    pdf.moveDown(0.3);
  }
  pdf
    .moveTo(PAGE.margin, pdf.y)
    .lineTo(PAGE.width - PAGE.margin, pdf.y)
    .stroke();
  pdf.moveDown(0.5);

  const totalRow = (label: string, amount: number, bold = false) => {
    const y = pdf.y;
    pdf.font(bold ? 'Helvetica-Bold' : 'Helvetica');
    pdf.text(label, COLUMNS.unit - 120, y, { width: 180, align: 'right' });
    pdf.text(money(amount), COLUMNS.tax, y, { width: 100, align: 'right' });
    pdf.moveDown(0.2);
  };
  totalRow(t('invoice.subtotal'), doc.totals.subtotal);
  if (doc.totals.couponDiscount > 0) totalRow(t('invoice.discount'), -doc.totals.couponDiscount);
  totalRow(t('invoice.delivery'), doc.totals.deliveryFee);
  totalRow(t('invoice.taxIncluded', { tax: doc.taxName }), doc.totals.taxTotal);
  totalRow(t('invoice.total'), doc.totals.total, true);
  pdf.moveDown();
  pdf
    .font('Helvetica')
    .fontSize(8)
    .text(t('invoice.footer'), PAGE.margin, pdf.y, {
      width: PAGE.width - 2 * PAGE.margin,
    });

  pdf.end();
  return done;
}
