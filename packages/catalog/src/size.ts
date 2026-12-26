/** Size chart units. Charts are stored in centimetres; inches are derived for display. */
export type SizeUnit = 'cm' | 'in';

const CM_PER_INCH = 2.54;

/** Centimetres to inches, to the nearest half inch (what garment charts quote). */
export function cmToInches(cm: number): number {
  return Math.round((cm / CM_PER_INCH) * 2) / 2;
}

/** A chart value for display in the chosen unit. */
export function sizeValue(cm: number, unit: SizeUnit): string {
  return unit === 'in' ? String(cmToInches(cm)) : String(cm);
}
