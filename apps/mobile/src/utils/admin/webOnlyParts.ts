// apps/mobile/src/utils/admin/webOnlyParts.ts
//
// A part of a phone admin section that stays on the web admin (docs/features/admin-parity, D5):
// the phone shows a row that opens the web, with one line on why. The parts and their lines
// live in the shared list (ADMIN_WEB_ONLY_PARTS in @firstline/shared/admin), so the web and
// the phone say the same. Pure: no React Native imports.

import { ADMIN_WEB_ONLY_PARTS } from '@firstline/shared/admin';

export type AdminWebOnlyPart = keyof typeof ADMIN_WEB_ONLY_PARTS;

/** The web section the part belongs to (the key's first half). */
export function webOnlyPartSection(part: AdminWebOnlyPart): string {
  return part.split('/')[0];
}

/** Why the part is on the web, as the shared list says it. */
export function webOnlyPartWhy(part: AdminWebOnlyPart): string {
  return ADMIN_WEB_ONLY_PARTS[part].why;
}

/** The server's web admin page (opened in the browser, not an API call); null without an address. */
export function webAdminPage(serverBase: string | null | undefined): string | null {
  const base = (serverBase ?? '').trim().replace(/\/+$/, '');
  if (!base) return null;
  return `${base}/admin`;
}

/**
 * The web address the row opens: `path` on the server when the part has a page of its own
 * (a mission's anesthesia settings), else the web admin at the part's section. Null without
 * a server address.
 */
export function webOnlyPartUrl(
  serverBase: string | null | undefined,
  part: AdminWebOnlyPart,
  path?: string,
): string | null {
  const base = (serverBase ?? '').trim().replace(/\/+$/, '');
  if (!base) return null;
  if (path) return `${base}${path.startsWith('/') ? path : `/${path}`}`;
  return `${webAdminPage(base)}?section=${encodeURIComponent(webOnlyPartSection(part))}`;
}
