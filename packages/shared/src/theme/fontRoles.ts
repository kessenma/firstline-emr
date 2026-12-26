/**
 * The shared font roles (packages/shared/assets/fonts/font-roles.json), typed.
 *
 * Imported as JSON (no fs), so the CSS generator, the sync script and tests can read it.
 * Not exported from the theme index: app code reads fonts through the generated CSS (web)
 * or, from Phase 6, fonts.generated.ts (phone).
 */

import fontRolesJson from '../../assets/fonts/font-roles.json';

export type FontApp = 'web' | 'site' | 'docs';
export type FontRoleName = 'sans' | 'mono' | 'display' | 'arabic';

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
}

export interface FontRoles {
  appFolders: Record<FontApp, string>;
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
