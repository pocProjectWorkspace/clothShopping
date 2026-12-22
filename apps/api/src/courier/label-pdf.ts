import PDFDocument from 'pdfkit';

export interface LabelDocument {
  awb: string;
  courier: string;
  orderNumber: string;
  /** "COD <amount>" or "PREPAID", already formatted for the label. */
  paymentLine: string;
  shipTo: { name: string; lines: string[]; phone: string };
  shipFrom: string;
  items: number;
}

/**
 * A 4x6 inch shipping label for the fake courier and as a fallback when a courier returns no
 * label. Real couriers supply their own.
 */
export async function renderLabelPdf(doc: LabelDocument): Promise<Buffer> {
  const pdf = new PDFDocument({ size: [288, 432], margin: 16, compress: false });
  const chunks: Buffer[] = [];
  pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });
  pdf.font('Helvetica-Bold').fontSize(16).text(doc.courier.toUpperCase());
  pdf.fontSize(22).text(doc.awb);
  pdf.moveDown(0.5);
  pdf.font('Helvetica').fontSize(10).text(doc.orderNumber);
  pdf.font('Helvetica-Bold').fontSize(14).text(doc.paymentLine);
  pdf.moveDown();
  pdf.font('Helvetica-Bold').fontSize(10).text('SHIP TO');
  pdf.font('Helvetica').fontSize(12).text(doc.shipTo.name);
  for (const line of doc.shipTo.lines) pdf.text(line);
  pdf.text(doc.shipTo.phone);
  pdf.moveDown();
  pdf.font('Helvetica-Bold').fontSize(10).text('FROM');
  pdf.font('Helvetica').fontSize(10).text(doc.shipFrom);
  pdf.moveDown();
  pdf.text(`Items: ${doc.items}`);
  pdf.end();
  return done;
}
