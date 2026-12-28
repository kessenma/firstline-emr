// apps/web/lib/org/theme.ts
//
// The organization's colours on whole pages (design-system plan D9, Phase 9). Staff pages
// follow them automatically whenever an admin set one (Kyle, Q9: no switch); patient pages keep
// their "Use these colors on patient pages" switch. Both get their CSS from the same shared
// function (orgThemeCss), so a colour reads the same on every page and on the phone.
//
// The CSS is built once per theme version (colours + logos + derivation rules), not per
// request: getOrgProfile() is already cached for 60 s and cleared on save.

import { LOGO_SIZES, orgThemeCss, orgThemeResetCss, orgThemeVersion, type PublicOrgProfile } from "@firstline/shared/org";
import type { OrgProfile } from "./profile";

type ThemeInputs = Pick<OrgProfile, "primaryColor" | "secondaryColor" | "logoHash" | "logoKeys">;

/** What clients cache the look by (`themeVersion` in GET /api/org/profile, Q20). */
export function themeVersionOf(profile: ThemeInputs): string {
  return orgThemeVersion({
    primaryColor: profile.primaryColor,
    secondaryColor: profile.secondaryColor,
    logoHashes: [profile.logoHash, profile.logoKeys?.wide?.hash, profile.logoKeys?.dark?.hash],
  });
}

/** URLs of the extra logos (Q8), each only when uploaded; undefined when neither is. */
export function logoVariantUrls(profile: Pick<OrgProfile, "logoKeys">): PublicOrgProfile["logoVariants"] {
  const wide = profile.logoKeys?.wide;
  const dark = profile.logoKeys?.dark;
  const out: NonNullable<PublicOrgProfile["logoVariants"]> = {};
  if (wide?.keys.wide) out.wide = `/api/org/logo/wide?v=${wide.hash}`;
  if (dark && LOGO_SIZES.every((size) => dark.keys[`${size}`])) {
    const urls = {} as Record<`${(typeof LOGO_SIZES)[number]}`, string>;
    for (const size of LOGO_SIZES) urls[`${size}`] = `/api/org/logo/dark-${size}?v=${dark.hash}`;
    out.dark = urls;
  }
  return out.wide || out.dark ? out : undefined;
}

export interface OrgThemeStyles {
  /** For every page (the root layout): the colours, or "" when none is set (no tag at all). */
  staff: string;
  /**
   * For patient page layouts, written after `staff`: the colours again when their switch is on,
   * the reset to Firstline's values when it is off and colours are set, "" with no colours.
   */
  patient: string;
}

const MAX_CACHED = 8;
const g = globalThis as unknown as { __orgThemeCss?: Map<string, OrgThemeStyles> };

/** The page CSS for a profile, cached by theme version and the patient-page switch. */
export function orgThemeStyles(profile: ThemeInputs & Pick<OrgProfile, "brandPatientPages">): OrgThemeStyles {
  const cache = (g.__orgThemeCss ??= new Map());
  const key = `${themeVersionOf(profile)}:${profile.brandPatientPages ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const staff = orgThemeCss(profile.primaryColor, profile.secondaryColor);
  const styles: OrgThemeStyles = {
    staff,
    patient: !staff ? "" : profile.brandPatientPages ? staff : orgThemeResetCss(),
  };
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value as string);
  cache.set(key, styles);
  return styles;
}
