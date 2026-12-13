/**
 * Locked Design System Tokens for erasmusa ("Airbnb Warmth + Midas Simplicity").
 *
 * - Light mode: crisp white cards on #F4F7FA canvas with 1px borders and subtle Airbnb elevation.
 * - Dark mode (Midas style): flat, deep, calm surfaces (#0B111A -> #141E2E -> #1D2B40) with 1px hairlines.
 * - No purple/blue neon gradients, glassmorphism, or heavy drop shadows.
 */

export const palette = {
  light: {
    bg: '#F4F7FA',
    surface: '#FFFFFF',
    surfaceAlt: '#E8EFF7',
    border: '#D8E2EE',
    textPrimary: '#0F1B2D',
    textMuted: '#4E627C',
    primary: '#2667C9',
    onPrimary: '#FFFFFF',
    primaryTint: '#DCE9FB',
    chatSent: '#2667C9',
    coral: '#E06D53',
    coralTint: '#FCECE8',
    sage: '#1F8A70',
    sageTint: '#E2F5F0',
    amber: '#C87A19',
    amberTint: '#FEF4E2',
  },
  dark: {
    bg: '#0B111A',
    surface: '#141E2E',
    surfaceAlt: '#1D2B40',
    border: '#263750',
    textPrimary: '#EDF2F7',
    textMuted: '#92A5BE',
    primary: '#63A0F8',
    onPrimary: '#0B111A',
    primaryTint: '#1B355B',
    chatSent: '#2355A3',
    coral: '#F28B72',
    coralTint: '#3B1E1A',
    sage: '#45C4A0',
    sageTint: '#12332A',
    amber: '#F0B45A',
    amberTint: '#362814',
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type SemanticPalette = (typeof palette)[ColorScheme];
export type ColorToken = keyof SemanticPalette;

/**
 * Spacing scale (4px base grid, aligned with DESIGN_SYSTEM.md).
 */
export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  12: 48,
} as const;

export type SpacingToken = keyof typeof spacing;
export type SpacingValue = (typeof spacing)[SpacingToken];

/**
 * Border radius tokens ("Airbnb Warmth + Midas Simplicity").
 */
export const radius = {
  none: 0,
  xs: 2,
  sm: 4,
  input: 12,
  banner: 12,
  card: 16,
  bubble: 18,
  hero: 20,
  pill: 9999,
} as const;

export type RadiusToken = keyof typeof radius;
export type RadiusValue = (typeof radius)[RadiusToken];

/**
 * Subtle Airbnb-style elevation for light mode cards only.
 * Dark mode remains completely flat with 1px hairline borders.
 */
export const cardElevation = {
  light: {
    shadowColor: '#0F1B2D',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  dark: {
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
  },
} as const;

export function getCardElevation(scheme: ColorScheme) {
  return cardElevation[scheme];
}

/**
 * Border width tokens.
 */
export const borderWidth = {
  none: 0,
  hairline: 1,
  focus: 2,
} as const;

export type BorderWidthToken = keyof typeof borderWidth;

/**
 * Font family definitions.
 * - Headings: Geist (with Instrument Serif editorial option)
 * - Body: Inter
 * - Technical / Numbers: JetBrains Mono (paired with tabular-nums)
 */
export const fontFamily = {
  heading: 'Geist',
  headingEditorial: 'Instrument Serif',
  body: 'Inter',
  mono: 'JetBrains Mono',
} as const;

export type FontFamilyToken = keyof typeof fontFamily;

export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

export type FontWeightToken = keyof typeof fontWeight;

export const fontVariant = {
  tabularNums: ['tabular-nums'] as const,
} as const;

/**
 * Typographic scale built via size, weight, and line-height hierarchy.
 */
export const typography = {
  display: {
    fontFamily: fontFamily.heading,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: fontWeight.semibold,
    letterSpacing: -0.6,
  },
  h1: {
    fontFamily: fontFamily.heading,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: fontWeight.semibold,
    letterSpacing: -0.4,
  },
  h2: {
    fontFamily: fontFamily.heading,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: fontWeight.semibold,
    letterSpacing: -0.2,
  },
  h3: {
    fontFamily: fontFamily.heading,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: fontWeight.semibold,
    letterSpacing: -0.1,
  },
  body: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: fontWeight.regular,
    letterSpacing: 0,
  },
  bodyMedium: {
    fontFamily: fontFamily.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: fontWeight.medium,
    letterSpacing: 0,
  },
  bodySmall: {
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: fontWeight.regular,
    letterSpacing: 0,
  },
  label: {
    fontFamily: fontFamily.body,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: fontWeight.medium,
    letterSpacing: 0.2,
  },
  caption: {
    fontFamily: fontFamily.body,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: fontWeight.regular,
    letterSpacing: 0.1,
  },
  mono: {
    fontFamily: fontFamily.mono,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: fontWeight.regular,
    letterSpacing: 0,
    fontVariant: fontVariant.tabularNums,
  },
  monoSmall: {
    fontFamily: fontFamily.mono,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: fontWeight.medium,
    letterSpacing: 0.2,
    fontVariant: fontVariant.tabularNums,
  },
} as const;

export type TypographyToken = keyof typeof typography;

/**
 * Accessibility and interaction minimum targets.
 */
export const layout = {
  minTouchTarget: 44,
  maxContentWidth: 460,
  maxFormWidth: 460,
} as const;

export const tokens = {
  palette,
  spacing,
  radius,
  cardElevation,
  borderWidth,
  fontFamily,
  fontWeight,
  fontVariant,
  typography,
  layout,
} as const;

export type DesignTokens = typeof tokens;

export function getPalette(scheme: ColorScheme): SemanticPalette {
  return palette[scheme];
}
