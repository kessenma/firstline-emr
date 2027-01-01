// apps/mobile/src/utils/admin/appearance.ts
//
// The phone's Appearance admin section (admin parity M6d), the web's
// sections/organization/AppearanceViewModel.ts in pure functions: the two organization
// colours, "Use these colors on patient pages", a reset, and the three logos (square, wide,
// for dark backgrounds). Colours, contrast notes and status warnings come from the shared
// orgTheme(), so the phone's preview is the one the web shows and the one phones build after a
// save (utils/orgThemeColors.ts).
//
// The web picks a colour with the browser's colour input; the phone has no such control
// without a native module, so it offers a row of preset swatches plus the hex field (and,
// as on the web, the colours found in the uploaded logo).
// Pure: no React Native imports.

import {
  ORG_COLOR_PRESETS,
  normalizeHex,
  type OrgThemeAdjustment,
  type OrgThemeWarning,
  type PublicOrgProfile,
} from '@firstline/shared/org';

/** The three logo slots (design-system Q8). `square` is the logo every server already had. */
export type LogoSlot = 'square' | 'wide' | 'dark';

export const LOGO_SLOTS: readonly { slot: LogoSlot; title: string; hint: string }[] = [
  {
    slot: 'square',
    title: 'Square logo',
    hint:
      'Best: a 1024 × 1024 PNG with a transparent background. PNG, JPEG or WebP, up to 5 MB, at least 256 × 256. Shown on the sign-in page, staff pages, patient pages, the iPhone app and chart exports.',
  },
  {
    slot: 'wide',
    title: 'Wide logo (optional)',
    hint:
      'Your logo with the name beside it, for headers. Best: 1200 × 300 PNG, transparent. Shown in the sign-in page header instead of the square logo and name.',
  },
  {
    slot: 'dark',
    title: 'Logo for dark backgrounds (optional)',
    hint: 'A light version of the square logo. Shown instead of the square logo when someone uses the dark theme.',
  },
];

/** The same upload/remove address the web uses for one slot. */
export function logoRoute(slot: LogoSlot): string {
  return slot === 'square' ? '/admin/POST/org-logo' : `/admin/POST/org-logo?variant=${slot}`;
}

/** The server's limit (apps/web/lib/org/logo.ts MAX_LOGO_BYTES), checked before sending. */
export const MAX_LOGO_BYTES = 5 * 1024 * 1024;
export const LOGO_TOO_BIG = 'The file is bigger than 5 MB.';

/**
 * Preset swatches for a phone without a colour wheel (the shared list: mid-dark steps of
 * Firstline's palette, without the reds and greens that look like status colours).
 */
export const COLOR_SWATCHES: readonly string[] = ORG_COLOR_PRESETS;

export interface AppearanceForm {
  primaryColor: string;
  secondaryColor: string;
  brandPatientPages: boolean;
}

export const EMPTY_APPEARANCE_FORM: AppearanceForm = {
  primaryColor: '',
  secondaryColor: '',
  brandPatientPages: false,
};

/** What GET /api/admin/GET/org-profile answers that this section reads. */
export interface AppearanceProfile {
  displayName: string;
  logoUrls: PublicOrgProfile['logoUrls'];
  logoVariants: PublicOrgProfile['logoVariants'] | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  brandPatientPages: boolean;
}

const isHexOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);

/** The answer's profile, field by field; an odd field reads as empty. */
export function appearanceProfileOf(answer: unknown): AppearanceProfile | null {
  const raw = (answer as { profile?: unknown } | null | undefined)?.profile;
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  return {
    displayName: typeof p.displayName === 'string' && p.displayName ? p.displayName : 'Firstline',
    logoUrls: p.logoUrls && typeof p.logoUrls === 'object' ? (p.logoUrls as AppearanceProfile['logoUrls']) : null,
    logoVariants:
      p.logoVariants && typeof p.logoVariants === 'object'
        ? (p.logoVariants as AppearanceProfile['logoVariants'])
        : null,
    primaryColor: isHexOrNull(p.primaryColor),
    secondaryColor: isHexOrNull(p.secondaryColor),
    brandPatientPages: p.brandPatientPages === true,
  };
}

/** The colours found in the uploaded logo, as the server lists them. */
export function suggestedColorsOf(answer: unknown): string[] {
  const raw = (answer as { suggestedColors?: unknown } | null | undefined)?.suggestedColors;
  return Array.isArray(raw) ? raw.filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) : [];
}

export function formFromProfile(profile: AppearanceProfile): AppearanceForm {
  return {
    primaryColor: profile.primaryColor ?? '',
    secondaryColor: profile.secondaryColor ?? '',
    brandPatientPages: profile.brandPatientPages,
  };
}

/** True when the form differs from what is saved (Save is off otherwise). */
export function formChanged(form: AppearanceForm, profile: AppearanceProfile | null): boolean {
  if (!profile) return false;
  return (
    form.primaryColor.trim() !== (profile.primaryColor ?? '') ||
    form.secondaryColor.trim() !== (profile.secondaryColor ?? '') ||
    form.brandPatientPages !== profile.brandPatientPages
  );
}

/** True when the form has no colours but the saved profile has (a reset waiting for Save). */
export function resetPending(form: AppearanceForm, profile: AppearanceProfile | null): boolean {
  return !!profile && !form.primaryColor && !form.secondaryColor && !!(profile.primaryColor || profile.secondaryColor);
}

/** The body the web sends: empty fields as null (Firstline's colours). */
export function colorsBody(form: AppearanceForm): {
  primaryColor: string | null;
  secondaryColor: string | null;
  brandPatientPages: boolean;
} {
  return {
    primaryColor: form.primaryColor.trim() || null,
    secondaryColor: form.secondaryColor.trim() || null,
    brandPatientPages: form.brandPatientPages,
  };
}

/** The picked colours as orgTheme() takes them; a half-typed value counts as none. */
export function normalizedPicks(form: AppearanceForm): { primary: string | null; secondary: string | null } {
  return {
    primary: form.primaryColor ? normalizeHex(form.primaryColor) : null,
    secondary: form.secondaryColor ? normalizeHex(form.secondaryColor) : null,
  };
}

/** A full #rrggbb value: the swatch beside the field shows it. */
export function isFullHex(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value.trim());
}

/** Same picks, same warnings: the admin already confirmed these (the web's warningsKey). */
export function warningsKey(warnings: readonly OrgThemeWarning[]): string {
  return warnings.map(w => `${w.color}:${w.status}:${w.value}`).join('|');
}

const KEY_LABELS: Record<OrgThemeAdjustment['key'], string> = {
  primary: 'Buttons',
  primaryText: 'Links and text',
  ring: 'Focus ring',
  brandAccent: 'Highlights',
};

/** One line per colour orgTheme() moved so text stays readable (the web's contrast notes). */
export function adjustmentLine(a: OrgThemeAdjustment): string {
  const mode = a.mode === 'light' ? 'Light mode' : 'Dark mode';
  return `${mode}, ${KEY_LABELS[a.key]}: ${a.from} → ${a.to} (${a.ratio.toFixed(1)}:1, yours ${a.fromRatio.toFixed(1)}:1, ${a.floor}:1 needed)`;
}

const STATUS_LABELS: Record<OrgThemeWarning['status'], string> = {
  error: 'the red Firstline uses for errors',
  success: 'the color Firstline uses for success',
};

/** The web's status warning, word for word. */
export function warningLine(w: OrgThemeWarning): string {
  return `The ${w.color} color is close to ${STATUS_LABELS[w.status]}.`;
}

/** Which slots hold a logo now. */
export function logosPresent(profile: AppearanceProfile | null): Record<LogoSlot, boolean> {
  return {
    square: !!profile?.logoUrls,
    wide: !!profile?.logoVariants?.wide,
    dark: !!profile?.logoVariants?.dark,
  };
}

/** The relative address of a slot's picture to show (largest square size), or null. */
export function logoPath(profile: AppearanceProfile | null, slot: LogoSlot): string | null {
  if (!profile) return null;
  if (slot === 'square') return profile.logoUrls?.['512'] ?? null;
  if (slot === 'wide') return profile.logoVariants?.wide ?? null;
  return profile.logoVariants?.dark?.['512'] ?? null;
}

/** A picked image as an upload part; null with a reason when it can't be sent. */
export function logoFileFrom(asset: {
  uri?: string | null;
  fileName?: string | null;
  name?: string | null;
  type?: string | null;
  fileSize?: number | null;
  size?: number | null;
}): { file: { uri: string; name: string; type: string } } | { error: string } {
  if (!asset.uri) return { error: "Couldn't read that image. Try another one." };
  const size = asset.fileSize ?? asset.size ?? null;
  if (typeof size === 'number' && size > MAX_LOGO_BYTES) return { error: LOGO_TOO_BIG };
  const name = asset.fileName || asset.name || 'logo.png';
  const lower = name.toLowerCase();
  const type =
    asset.type ||
    (lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
        ? 'image/webp'
        : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
          ? 'image/jpeg'
          : 'application/octet-stream');
  return { file: { uri: asset.uri, name, type } };
}
