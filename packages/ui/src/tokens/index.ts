/**
 * @vocamori/ui — Unified Design Tokens (TypeScript Single Source of Truth)
 * Mirrors CSS Custom Properties defined in `src/styles/tokens.css`.
 */

export type ThemeMode = 'light' | 'dark' | 'study' | 'system';

export const primitiveColors = {
  forest: '#064d40',
  teal: '#075d60',
  mint: '#48dfba',
  mintHover: '#78ebcf',
  leaf: '#a6ed8a',
  cream: '#fdfcf8',
  white: '#ffffff',
  sage: '#e8efe8',
  lavender: '#efedf4',
  coral: '#ffb7b2',
  coralSoft: '#ffe4e1',
  lilacSoft: '#e6e6fa',
  ink: '#292524',
  muted: '#78716c',
  danger: '#b42318',
  dangerDark: '#ffa3a3',
  success: '#15803d',
  successSoft: '#dcfce7',
  warning: '#b45309',
  warningSoft: '#fef3c7',
  info: '#0369a1',
  infoSoft: '#e0f2fe',
  border: '#e9e5df',
  stoneHover: '#4a4441',
  coralHover: '#ffaaa4',
  sageDark: '#879d89',
  sageMid: '#a8bba8',
  sageLight: '#d1ddd0',
  focus: '#075d60',
  legacyInk: '#153140',
  legacyMuted: '#647078',
  legacyLine: '#d9dfdf',
  legacyTeal: '#087c80',
  legacyBlue: '#096de8',
  legacyOrange: '#e7853d',
  legacyHighlight: '#f1d68d',
} as const;

export const semanticColors = {
  bgPage: 'var(--color-bg-page)',
  bgSurface: 'var(--color-bg-surface)',
  bgElevated: 'var(--color-bg-elevated)',
  bgSubtle: 'var(--color-bg-subtle)',
  bgSecondary: 'var(--color-bg-secondary)',
  bgAccentSoft: 'var(--color-bg-accent-soft)',
  bgOverlay: 'var(--color-bg-overlay)',
  textPrimary: 'var(--color-text-primary)',
  textSecondary: 'var(--color-text-secondary)',
  textMuted: 'var(--color-text-muted)',
  textInverse: 'var(--color-text-inverse)',
  borderDefault: 'var(--color-border-default)',
  borderStrong: 'var(--color-border-strong)',
  actionPrimary: 'var(--color-action-primary)',
  actionPrimaryHover: 'var(--color-action-primary-hover)',
  actionOnPrimary: 'var(--color-action-on-primary)',
  actionOnDark: 'var(--color-action-on-dark)',
  danger: 'var(--color-danger)',
  dangerSoft: 'var(--color-danger-soft)',
  success: 'var(--color-success)',
  successSoft: 'var(--color-success-soft)',
  warning: 'var(--color-warning)',
  warningSoft: 'var(--color-warning-soft)',
  info: 'var(--color-info)',
  infoSoft: 'var(--color-info-soft)',
  focus: 'var(--color-focus)',
  focusRing: 'var(--color-focus-ring)',
} as const;

export const studyColors = {
  page: 'var(--color-study-page)',
  workspace: 'var(--color-study-workspace)',
  surface: 'var(--color-study-surface)',
  raised: 'var(--color-study-raised)',
  hover: 'var(--color-study-hover)',
  line: 'var(--color-study-line)',
  lineStrong: 'var(--color-study-line-strong)',
  text: 'var(--color-study-text)',
  secondary: 'var(--color-study-secondary)',
  muted: 'var(--color-study-muted)',
  accent: 'var(--color-study-accent)',
  accentHover: 'var(--color-study-accent-hover)',
  accentSoft: 'var(--color-study-accent-soft)',
  onAccent: 'var(--color-study-on-accent)',
} as const;

export const srsColors = {
  newBg: 'var(--color-srs-new-bg)',
  newText: 'var(--color-srs-new-text)',
  learningBg: 'var(--color-srs-learning-bg)',
  learningText: 'var(--color-srs-learning-text)',
  dueBg: 'var(--color-srs-due-bg)',
  dueText: 'var(--color-srs-due-text)',
  reviewBg: 'var(--color-srs-review-bg)',
  reviewText: 'var(--color-srs-review-text)',
  masteredBg: 'var(--color-srs-mastered-bg)',
  masteredText: 'var(--color-srs-mastered-text)',
} as const;

export const colors = {
  primitive: primitiveColors,
  semantic: semanticColors,
  study: studyColors,
  srs: srsColors,
} as const;

export const typography = {
  fonts: {
    sans: 'var(--font-sans)',
    accent: 'var(--font-accent)',
    mono: 'var(--font-mono)',
    fallback: 'var(--font-fallback)',
  },
  sizes: {
    xs: 'var(--font-size-xs)',
    sm: 'var(--font-size-sm)',
    md: 'var(--font-size-md)',
    lg: 'var(--font-size-lg)',
    xl: 'var(--font-size-xl)',
    '2xl': 'var(--font-size-2xl)',
    '3xl': 'var(--font-size-3xl)',
    body: 'var(--font-size-body)',
    sectionTitle: 'var(--font-size-section-title)',
    display: 'var(--font-size-display)',
  },
  weights: {
    regular: 'var(--font-weight-regular)',
    medium: 'var(--font-weight-medium)',
    semibold: 'var(--font-weight-semibold)',
    bold: 'var(--font-weight-bold)',
  },
  tracking: {
    tight: 'var(--tracking-tight)',
    normal: 'var(--tracking-normal)',
    wide: 'var(--tracking-wide)',
    display: 'var(--tracking-display)',
  },
  lineHeights: {
    tight: 'var(--line-height-tight)',
    snug: 'var(--line-height-snug)',
    body: 'var(--line-height-body)',
    relaxed: 'var(--line-height-relaxed)',
  },
} as const;

export const spacing = {
  0: 'var(--space-0)',
  1: 'var(--space-1)',
  2: 'var(--space-2)',
  3: 'var(--space-3)',
  4: 'var(--space-4)',
  5: 'var(--space-5)',
  6: 'var(--space-6)',
  8: 'var(--space-8)',
  10: 'var(--space-10)',
  12: 'var(--space-12)',
  16: 'var(--space-16)',
  20: 'var(--space-20)',
} as const;

export type SpacingToken = keyof typeof spacing;

export const sizing = {
  controlSm: 'var(--size-control-sm)',
  controlMd: 'var(--size-control-md)',
  controlLg: 'var(--size-control-lg)',
  iconXs: 'var(--size-icon-xs)',
  iconSm: 'var(--size-icon-sm)',
  iconMd: 'var(--size-icon-md)',
  iconLg: 'var(--size-icon-lg)',
  containerSm: 'var(--size-container-sm)',
  containerMd: 'var(--size-container-md)',
  containerLg: 'var(--size-container-lg)',
  containerXl: 'var(--size-container-xl)',
} as const;

export const radii = {
  xs: 'var(--radius-xs)',
  sm: 'var(--radius-sm)',
  control: 'var(--radius-control)',
  md: 'var(--radius-md)',
  lg: 'var(--radius-lg)',
  xl: 'var(--radius-xl)',
  card: 'var(--radius-card)',
  container: 'var(--radius-container)',
  containerLarge: 'var(--radius-container-large)',
  pill: 'var(--radius-pill)',
} as const;

export type RadiusToken = keyof typeof radii;

export const shadows = {
  xs: 'var(--shadow-xs)',
  soft: 'var(--shadow-soft)',
  md: 'var(--shadow-md)',
  lg: 'var(--shadow-lg)',
  menu: 'var(--shadow-menu)',
  dialog: 'var(--shadow-dialog)',
  focus: 'var(--shadow-focus)',
} as const;

export const zIndex = {
  content: 'var(--z-content)',
  sticky: 'var(--z-sticky)',
  navigation: 'var(--z-navigation)',
  dropdown: 'var(--z-dropdown)',
  popover: 'var(--z-popover)',
  grain: 'var(--z-grain)',
  modal: 'var(--z-modal)',
  toast: 'var(--z-toast)',
  tooltip: 'var(--z-tooltip)',
  extensionOverlay: 'var(--z-extension-overlay)',
  extensionContent: 'var(--z-extension-content)',
} as const;

export const breakpoints = {
  mobile: 520,
  extension: 700,
  tablet: 800,
  desktop: 1200,
} as const;

export const motion = {
  fast: 'var(--motion-fast)',
  interactionDuration: 'var(--motion-interaction-duration)',
  accordionDuration: 'var(--motion-accordion-duration)',
  revealDuration: 'var(--motion-reveal-duration)',
  floatDuration: 'var(--motion-float-duration)',
  ease: 'var(--motion-ease)',
  easeOut: 'var(--motion-ease-out)',
} as const;

export const themes = {
  light: {
    name: 'light',
    bgPage: primitiveColors.cream,
    bgSurface: primitiveColors.white,
    textPrimary: primitiveColors.ink,
    textMuted: primitiveColors.muted,
    borderDefault: primitiveColors.border,
    actionPrimary: primitiveColors.teal,
  },
  dark: {
    name: 'dark',
    bgPage: '#101217',
    bgSurface: '#181b22',
    textPrimary: '#f2f4f8',
    textMuted: '#aeb5c0',
    borderDefault: '#343a45',
    actionPrimary: primitiveColors.mint,
  },
  study: {
    name: 'study',
    bgPage: '#101217',
    bgSurface: '#181b22',
    textPrimary: '#f2f4f8',
    textMuted: '#9ba5b3',
    borderDefault: '#343a45',
    actionPrimary: primitiveColors.mint,
  },
} as const;

export const tokens = {
  colors,
  typography,
  spacing,
  sizing,
  radii,
  shadows,
  zIndex,
  breakpoints,
  motion,
  themes,
} as const;

/** Construct a CSS variable reference `var(--<name>)`. */
export function cssVar(name: string, fallback?: string): string {
  const normalized = name.startsWith('--') ? name : `--${name}`;
  return fallback ? `var(${normalized}, ${fallback})` : `var(${normalized})`;
}
