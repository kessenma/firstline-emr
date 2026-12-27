// Mobile color theme — the semantic colours come from @firstline/shared/theme.
// Source of truth for palette/brand/role colors and for lightColors/darkColors:
// packages/shared/src/theme (palette.ts, semantic.ts). Change values there, not here.

import {
  palette,
  brandColors,
  roleColors,
  documentTypeColors,
  medicalStatusColors,
  lightTheme as sharedLightTheme,
  darkTheme as sharedDarkTheme,
} from '@firstline/shared/theme';

// Re-export shared values so existing mobile imports don't break
export { palette, brandColors, roleColors, documentTypeColors, medicalStatusColors };

// Light theme colors (every key and value pinned by __tests__/colors.pinned.test.ts)
export const lightColors = sharedLightTheme;

// Dark theme colors (matching web dark theme)
export const darkColors = sharedDarkTheme;
