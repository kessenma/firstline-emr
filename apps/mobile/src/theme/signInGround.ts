// The fixed dark ground of the sign-in, sign-up and server screens (AnimatedGradientBackground).
// It is dark in both appearances, so these screens draw with the dark theme's roles. Since the
// design-system Phase 7 the ground is a neutral near-black with grey blobs and the highlights are
// near-white (they were navy and teal).
import { darkColors } from '../utils/colors';

export const signInGround = {
  /** The ground itself, under the blobs */
  background: darkColors.background,
  text: darkColors.text,
  textSecondary: darkColors.textSecondary,
  /** Links, icons and selected words (was teal 400): near-white, 18:1 on the ground */
  accent: darkColors.primaryText,
  /** Faint wash for selected cards and chips (was a 10-20% teal) */
  accentWash: 'rgba(250, 250, 250, 0.12)',
  /** Main buttons, ticked boxes, progress (was teal 500/600) and the label on them */
  fill: darkColors.primary,
  fillForeground: darkColors.primaryForeground,
  /** A switch that is on: the conventional green */
  switchOn: darkColors.success,
  /** The fixed dark sheets on these screens (terms, staff agreement); was a navy-tinted #1a1a2e */
  sheet: darkColors.surfaceSecondary,
  errorText: darkColors.errorText,
  warningText: darkColors.warningText,
} as const;
