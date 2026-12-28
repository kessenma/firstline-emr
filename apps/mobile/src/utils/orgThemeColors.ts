// apps/mobile/src/utils/orgThemeColors.ts
//
// The organization's colours on the phone (design-system plan D9, Phase 9). The server's
// profile carries the two picks; the shared orgTheme() works out every shade with the same
// contrast floors as the web, and createTheme(mode, brand) lays them over Firstline's
// greyscale theme. Status colours (error, warning, success, allergy) are never touched.
//
// Pure (no React Native imports), so it is tested in both themes. The cached profile is read at
// launch (services/OrgProfileService), so the colours show offline from the first screen.

import {
  orgTheme,
  type OrgTheme,
  type OrgThemeColors,
  type OrgThemeKey,
  type PublicOrgProfile,
} from '@firstline/shared/org';
import type { SemanticColorKey } from '@firstline/shared/theme';

/** orgTheme()'s colours for both modes (no adjustment notes: the phone only draws them). */
export type OrgThemeByMode = Pick<OrgTheme, 'light' | 'dark'>;

/**
 * Which phone colour keys each brandable key drives. `brandAccent` has no phone key yet: the
 * phone has no highlight/progress role, and the sync-status wash at the top of screens is a
 * status colour (connected / offline / connecting), so it stays fixed.
 */
export const PHONE_BRAND_KEYS: Readonly<Partial<Record<OrgThemeKey, readonly SemanticColorKey[]>>> = {
  primary: ['primary', 'primaryLight'],
  primaryHover: ['primaryDark'],
  primaryForeground: ['primaryForeground'],
  primaryText: ['primaryText'],
  ring: ['ring'],
};

/** Every phone key an organization colour may change. */
export const PHONE_BRANDABLE_KEYS: readonly SemanticColorKey[] = Object.values(PHONE_BRAND_KEYS).flat() as SemanticColorKey[];

/** `base` with one mode of orgTheme() on top. No brand (or no picked colour): `base` itself. */
export function brandedColors<T extends Readonly<Record<string, string>>>(
  base: T,
  brand: OrgThemeColors | null | undefined,
): T {
  if (!brand) return base;
  let out: Record<string, string> | null = null;
  for (const [brandKey, phoneKeys] of Object.entries(PHONE_BRAND_KEYS)) {
    const value = brand[brandKey as OrgThemeKey];
    if (!value) continue;
    out ??= { ...base };
    for (const key of phoneKeys ?? []) if (key in base) out[key] = value;
  }
  return (out ?? base) as T;
}

type ThemeProfile = Pick<PublicOrgProfile, 'primaryColor' | 'secondaryColor'> & Pick<Partial<PublicOrgProfile>, 'themeVersion'>;

/** The organization's colours for both modes, or null when it picked none (Firstline's look). */
export function orgThemeFromProfile(profile: ThemeProfile | null | undefined): OrgThemeByMode | null {
  if (!profile || (!profile.primaryColor && !profile.secondaryColor)) return null;
  const theme = orgTheme(profile.primaryColor, profile.secondaryColor);
  if (Object.keys(theme.light).length === 0) return null;
  return { light: theme.light, dark: theme.dark };
}

/**
 * What the theme is rebuilt on: the server's `themeVersion` (Q20), or the two colours for a
 * server from before it. Equal keys mean the phone keeps the theme it already built.
 */
export function orgThemeKey(profile: ThemeProfile | null | undefined): string {
  if (!profile) return 'none';
  return profile.themeVersion
    ? `v:${profile.themeVersion}`
    : `c:${profile.primaryColor ?? ''}|${profile.secondaryColor ?? ''}`;
}
