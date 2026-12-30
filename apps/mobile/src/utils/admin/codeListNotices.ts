// apps/mobile/src/utils/admin/codeListNotices.ts
//
// The one-time reminder to add the code list notices to the organization's own staff terms
// (Q107), as the web's Admin Dashboard shows it (apps/web/components/adminDashboard/
// code-list-notices/, rule in apps/web/lib/org/codeListNotices.ts). Admin parity M7.
//
//   GET  /api/admin/GET/code-list-notices   → { show, section, dismissed? }
//   POST /api/admin/POST/code-list-notices  → { dismissed: true } (for this account, on every
//                                              device, Q124)
//
// The server decides whether it applies (published own staff terms without the notices) and
// sends the built-in "Code lists" section to copy; the phone never writes the notices' text.

import { adminRequest, type AdminResult } from './userSectionsApi';

/** What the reminder needs (the web's CodeListNoticesReminder). */
export interface CodeListNoticesReminder {
  /** The organization published its own staff terms and they lack a notice. */
  show: boolean;
  /** The built-in section to copy (only when `show`). */
  section: string | null;
  /** This admin closed it before, on any device (Q124). Older servers omit it. */
  dismissed?: boolean;
}

/** The fields of an answer, one by one; anything odd reads as "nothing to show". */
export function reminderOf(answer: unknown): CodeListNoticesReminder {
  const a = (answer && typeof answer === 'object' ? answer : {}) as Record<string, unknown>;
  return {
    show: a.show === true,
    section: typeof a.section === 'string' && a.section.trim() ? a.section : null,
    ...(typeof a.dismissed === 'boolean' ? { dismissed: a.dismissed } : {}),
  };
}

/**
 * Whether the dashboard shows the reminder: it applies, this admin hasn't closed it on any
 * device, and it wasn't just closed here (the same rule as the web's `reminderVisible`).
 */
export function reminderVisible(data: CodeListNoticesReminder | null | undefined, closedHere: boolean): boolean {
  return !closedHere && !!data?.show && !data.dismissed && !!data.section;
}

/** Where the docs explain staff terms (the web card's "About staff terms"). */
export const STAFF_TERMS_DOCS_URL = 'https://docs.firstline.care/admin/organization/#legal-documents';

export async function loadCodeListNoticesReminder(): Promise<AdminResult<CodeListNoticesReminder>> {
  const result = await adminRequest<unknown>(
    '/admin/GET/code-list-notices',
    {},
    "Couldn't check the staff terms",
  );
  return result.ok ? { ok: true, data: reminderOf(result.data) } : result;
}

export function dismissCodeListNoticesReminder(): Promise<AdminResult<{ dismissed: boolean }>> {
  return adminRequest<{ dismissed: boolean }>(
    '/admin/POST/code-list-notices',
    { method: 'POST', body: {} },
    "Couldn't save that",
  );
}
