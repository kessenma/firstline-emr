export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
  huge: 48,
  massive: 64,
} as const;

export const borderRadius = {
  none: 0,
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  xxl: 20,
  full: 9999,
  pill: 99,
} as const;

/**
 * Corner radius under Tailwind's names, with the values the web renders today (Tailwind 4
 * defaults), so `md` means 6 everywhere (design-system plan D5). The phone still uses
 * `borderRadius` above (its `md` is 8); its rename to these names is a later, invisible codemod.
 */
export const radii = {
  none: 0,
  xs: 2,
  sm: 4,
  md: 6,
  lg: 8,
  xl: 12,
  '2xl': 16,
  '3xl': 24,
  '4xl': 32,
  full: 9999,
} as const;

/**
 * The phone's font sizes by its old names (base = 14). Kept as is: ~1,341 phone call sites
 * read it. New code takes `typeScale` / `typeRoles` from typography.ts.
 */
export const typographyScale = {
  xs: 11,
  sm: 12,
  base: 14,
  md: 16,
  lg: 18,
  xl: 20,
  xxl: 24,
  xxxl: 28,
  huge: 32,
  massive: 40,
} as const;
