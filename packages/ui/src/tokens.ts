/** Bazaar Pop tokens as values, for the mobile app and anything that cannot read tokens.css. */
export const colors = {
  coral: '#D9381E',
  coralSoft: '#FFEAE3',
  ink: '#1F1B4D',
  muted: '#6B6880',
  line: '#EFE3DA',
  cream: '#FFF8F3',
  success: '#0E8A4F',
  sun: '#FFC83D',
  white: '#FFFFFF',
} as const;

export const radii = { card: 14, pill: 999 } as const;

export const fontSizes = { xs: 12, sm: 14, base: 16, lg: 20, xl: 28 } as const;

export const fontFamily = 'Plus Jakarta Sans';

/** Minimum size of anything tappable, in CSS pixels. */
export const tapTarget = 44;
