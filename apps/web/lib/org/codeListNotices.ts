// apps/web/lib/org/codeListNotices.ts
//
// The code list notices (LOINC's and NLM's, Q97) in the organization's own staff terms (Q107).
// The built-in staff terms end with a "Code lists" section carrying both; an organization that
// published its own terms before that section existed doesn't have it until an admin adds it,
// so the Admin Dashboard reminds admins once (CodeListNoticesReminder). Pure: the database
// read is getCodeListNoticesReminder in legal.ts.
//
// The notices' text is never written here: it comes from lib/codes (the bundle headers) and
// from the built-in staff terms template.

import { BASE_LANGUAGE } from "@firstline/shared/org";
import { getLegalTemplate } from "@firstline/shared/legal-content/templates";
import { LOINC_NOTICE } from "../codes/loinc";
import { RXNORM_NOTICE } from "../codes/rxnorm";

/** The notices published staff terms should carry, word for word. */
export const CODE_LIST_NOTICES: readonly string[] = [LOINC_NOTICE, RXNORM_NOTICE];

/** Line breaks, quote marks and emphasis don't matter; the words do. */
function normalize(text: string): string {
  return text
    .replace(/[>*_`#]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Whether a staff terms text carries every code list notice. */
export function hasCodeListNotices(text: string): boolean {
  const t = normalize(text);
  return CODE_LIST_NOTICES.every((n) => t.includes(normalize(n)));
}

/**
 * The "Code lists" section of the built-in staff terms, as markdown (heading and notices), for
 * an admin to copy into their own terms. Empty if the template has no such section.
 */
export function codeListNoticesSection(): string {
  const markdown = getLegalTemplate("staff_terms", BASE_LANGUAGE)?.markdown ?? "";
  const start = markdown.search(/^## Code lists\b/m);
  if (start < 0) return "";
  const rest = markdown.slice(start);
  const next = rest.slice(3).search(/^## /m);
  return (next < 0 ? rest : rest.slice(0, next + 3)).trim();
}

/** What the Admin Dashboard's reminder needs (GET /api/admin/GET/code-list-notices). */
export interface CodeListNoticesReminder {
  /** The organization published its own staff terms and they lack a notice. */
  show: boolean;
  /** The built-in section to copy (only when `show`). */
  section: string | null;
  /** This admin closed it before, on any device (Q124). Older servers omit it. */
  dismissed?: boolean;
}

/** `publishedStaffTerms` is the published text, or null while the built-in terms are in use. */
export function codeListNoticesReminder(publishedStaffTerms: string | null): CodeListNoticesReminder {
  const show = publishedStaffTerms !== null && !hasCodeListNotices(publishedStaffTerms);
  return { show, section: show ? codeListNoticesSection() || null : null };
}

/**
 * Whether the Admin Dashboard shows the reminder: it applies, this admin hasn't closed it on any
 * device (Q124), and it wasn't just closed in this visit.
 */
export function reminderVisible(data: CodeListNoticesReminder | undefined, closedHere: boolean): boolean {
  return !closedHere && !!data?.show && !data.dismissed && !!data.section;
}
