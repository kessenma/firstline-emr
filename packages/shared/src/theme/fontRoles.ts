/**
 * The shared font roles (packages/shared/assets/fonts/font-roles.json), typed.
 *
 * Imported as JSON (no fs), so the CSS generator, the sync script and tests can read it.
 * Not exported from the theme index: app code reads fonts through the generated CSS (web)
 * or, from Phase 6, fonts.generated.ts (phone).
 */

import fontRolesJson from '../../assets/fonts/font-roles.json';

export type FontApp = 'web' | 'site' | 'docs' | 'research';
export type FontRoleName = 'sans' | 'mono' | 'arabic';

export interface FontRoleSpec {
  family: string;
  file: string;
  license: string;
  /** The next/font/local `variable` the apps set on <html>. */
  cssVariable: string;
  weights: string;
  apps: FontApp[];
  preload: boolean;
  unicodeRange?: string;
  source: string;
  /** Phone files per weight, relative to assets/fonts (Phase 6). Only sans and mono. */
  native?: Record<string, string>;
  nativeLicense?: string;
  nativeSource?: string;
}

/** Where the phone's font files go and which Xcode project, group and plists list them. */
export interface PhoneFontTargets {
  folders: { ios: string; android: string };
  xcodeProject: string;
  xcodeTarget: string;
  xcodeParentGroup: string;
  xcodeGroup: string;
  plists: string[];
}

export interface FontRoles {
  appFolders: Record<FontApp, string>;
  phone: PhoneFontTargets;
  roles: Record<FontRoleName, FontRoleSpec>;
}

export const fontRoles = fontRolesJson as unknown as FontRoles;

export const fontApps = Object.keys(fontRoles.appFolders) as FontApp[];

/** The roles an app loads, in role order. */
export function rolesForApp(app: FontApp): [FontRoleName, FontRoleSpec][] {
  return (Object.entries(fontRoles.roles) as [FontRoleName, FontRoleSpec][]).filter(([, spec]) =>
    spec.apps.includes(app),
  );
}

/** Font and licence files an app's folder must hold, by file name. */
export function filesForApp(app: FontApp): string[] {
  return rolesForApp(app).flatMap(([, spec]) => [spec.file, spec.license]);
}

/** A phone font file: its role, weight and path relative to assets/fonts. */
export interface NativeFontFile {
  role: FontRoleName;
  weight: number;
  /** Relative to packages/shared/assets/fonts, e.g. native/Inter-Regular.ttf */
  source: string;
  /** File name in the app, e.g. Inter-Regular.ttf */
  file: string;
}

/** Every phone font file, in role then weight order. */
export function nativeFontFiles(): NativeFontFile[] {
  return (Object.entries(fontRoles.roles) as [FontRoleName, FontRoleSpec][]).flatMap(
    ([role, spec]) =>
      Object.entries(spec.native ?? {})
        .map(([weight, source]) => ({
          role,
          weight: Number(weight),
          source,
          file: source.split('/').pop() as string,
        }))
        .sort((a, b) => a.weight - b.weight),
  );
}
