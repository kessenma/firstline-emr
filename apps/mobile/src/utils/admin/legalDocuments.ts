// apps/mobile/src/utils/admin/legalDocuments.ts
//
// The phone's Legal Documents admin section (admin parity M6d), the web's
// sections/organization/LegalDocumentsView.tsx and its view model in pure functions: the list
// with each language's state, the checkbox list a patient ticks, the publish body and the lines
// of the version history. The preview itself is the shared renderLegalDraft(), the same code
// the server runs at publish time, so what the phone previews is what readers get.
// Pure: no React Native imports.

import {
  BASE_LANGUAGE,
  LEGAL_DOCUMENT_KINDS,
  type ConsentCheckbox,
  type LegalDocumentKind,
  type PatientLanguage,
} from '@firstline/shared/org';

export type LegalStatus = 'not_started' | 'draft' | 'published';

/** One row of GET /api/admin/GET/legal-documents (no query). */
export interface LegalDocumentSummary {
  kind: LegalDocumentKind;
  language: PatientLanguage;
  status: LegalStatus;
  currentVersion: number | null;
  effectiveAt: string | null;
  draftChanged: boolean;
  olderThanBase: boolean;
  translationChecked: boolean;
  detailsChanged: boolean;
}

export interface LegalVersionInfo {
  id: string;
  version: number;
  effectiveAt: string;
  publishedAt: string;
  publishedBy: string | null;
  requiresReacceptance: boolean;
  translationChecked: boolean;
  agreements: number;
}

/** GET ?kind=&language=: one document's draft and version history. */
export interface LegalDocumentDetail {
  kind: LegalDocumentKind;
  language: PatientLanguage;
  draftMarkdown: string;
  draftCheckboxes: ConsentCheckbox[];
  templateId: string | null;
  translationChecked: boolean;
  translationCheckedBy: string | null;
  translationCheckedAt: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  currentVersionId: string | null;
  versions: LegalVersionInfo[];
  basePublished: boolean;
}

/** Where each document shows (the web's words). */
export const WHERE_SHOWN: Record<LegalDocumentKind, string> = {
  staff_terms: 'Staff signup (web and app) and the link on the login page.',
  staff_privacy: 'Staff signup (web and app) and the link on the login page.',
  patient_agreement: 'The intake form, before the patient submits. Patients tick its checkboxes.',
  patient_privacy: 'A link on the intake form and the prescription page.',
};

export const LEGAL_DISCLAIMER =
  'The boilerplate is a starting point, not legal advice. Have each document reviewed for your organization and the countries you work in before you publish it.';

/** Staff documents may ask existing staff to agree again; patient documents can't. */
export function isStaffDocument(kind: LegalDocumentKind): boolean {
  return kind === 'staff_terms' || kind === 'staff_privacy';
}

/** The rows of one document kind, in the server's order. */
export function rowsOfKind(documents: readonly LegalDocumentSummary[], kind: LegalDocumentKind): LegalDocumentSummary[] {
  return documents.filter(d => d.kind === kind);
}

/** The kinds the list shows, in the web's order, each with its rows. */
export function documentGroups(
  documents: readonly LegalDocumentSummary[],
): { kind: LegalDocumentKind; rows: LegalDocumentSummary[]; englishPublished: boolean }[] {
  return LEGAL_DOCUMENT_KINDS.map(kind => {
    const rows = rowsOfKind(documents, kind);
    return { kind, rows, englishPublished: rows.some(r => r.language === BASE_LANGUAGE && !!r.currentVersion) };
  });
}

export type BadgeTone = 'neutral' | 'success' | 'warning';

/** A short date the way the web prints `toLocaleDateString()`, from an ISO string; '' if odd. */
export function shortDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

/** A date and time (UTC) from an ISO string, for "saved" and "published" lines. */
export function shortDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso);
  return m ? `${m[1]} ${m[2]} UTC` : shortDate(iso);
}

/** The badges of one row, the web's StatusBadges in words. */
export function statusBadges(row: LegalDocumentSummary, englishPublished: boolean): { label: string; tone: BadgeTone }[] {
  // What readers get while this language has nothing published: the published English
  // version once there is one, else the built-in text in this language.
  const fallback = row.language !== BASE_LANGUAGE && englishPublished ? 'patients see English' : 'built-in text in use';
  const out: { label: string; tone: BadgeTone }[] = [];
  if (row.status === 'not_started') out.push({ label: `Not started (${fallback})`, tone: 'neutral' });
  if (row.status === 'draft') out.push({ label: `Draft (${fallback})`, tone: 'neutral' });
  if (row.status === 'published') {
    const date = shortDate(row.effectiveAt);
    out.push({ label: `Published v${row.currentVersion}${date ? ` · ${date}` : ''}`, tone: 'success' });
  }
  if (row.draftChanged) out.push({ label: 'Draft edited since publishing', tone: 'neutral' });
  if (row.olderThanBase) out.push({ label: 'Older than English', tone: 'neutral' });
  if (!row.translationChecked) out.push({ label: 'Translation not checked', tone: 'warning' });
  if (row.detailsChanged) out.push({ label: 'Uses old organization details', tone: 'neutral' });
  return out;
}

// ── Checkboxes a patient ticks ──

/** Most boxes a patient agreement may have (the web's Add button stops there). */
export const MAX_CHECKBOXES = 12;

/** A key for a new box: item_<n>, the first n not taken (the web's rule). */
export function nextCheckboxKey(list: readonly ConsentCheckbox[]): string {
  let n = list.length + 1;
  while (list.some(c => c.key === `item_${n}`)) n++;
  return `item_${n}`;
}

export function addCheckbox(list: readonly ConsentCheckbox[]): ConsentCheckbox[] {
  if (list.length >= MAX_CHECKBOXES) return [...list];
  return [...list, { key: nextCheckboxKey(list), text: '', required: true }];
}

export function updateCheckbox(
  list: readonly ConsentCheckbox[],
  index: number,
  patch: Partial<ConsentCheckbox>,
): ConsentCheckbox[] {
  return list.map((c, i) => (i === index ? { ...c, ...patch } : c));
}

export function removeCheckbox(list: readonly ConsentCheckbox[], index: number): ConsentCheckbox[] {
  return list.filter((_, i) => i !== index);
}

/** Moves one box up (-1) or down (+1); a move past either end changes nothing. */
export function moveCheckbox(list: readonly ConsentCheckbox[], index: number, by: -1 | 1): ConsentCheckbox[] {
  const to = index + by;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(to, 0, item);
  return next;
}

// ── Publishing ──

/** Today as YYYY-MM-DD (UTC), the effective date the web proposes. */
export function todayDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** A real calendar date typed as YYYY-MM-DD. */
export function isValidDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return false;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value.trim();
}

export interface PublishChoice {
  effectiveDate: string;
  requiresReacceptance: boolean;
  confirmUnchecked: boolean;
}

/** The publish action as the web sends it: the date at 00:00 UTC, the two choices. */
export function publishBody(choice: PublishChoice): {
  action: 'publish';
  effectiveAt: string | null;
  requiresReacceptance: boolean;
  confirmUnchecked: boolean;
} {
  const date = choice.effectiveDate.trim();
  return {
    action: 'publish',
    effectiveAt: date ? new Date(`${date}T00:00:00Z`).toISOString() : null,
    requiresReacceptance: choice.requiresReacceptance,
    confirmUnchecked: choice.confirmUnchecked,
  };
}

/** Publish is offered once the draft has text, and for a translation once English is out. */
export function canPublish(input: { markdown: string; language: PatientLanguage; basePublished: boolean }): boolean {
  if (input.markdown.trim() === '') return false;
  return input.language === BASE_LANGUAGE || input.basePublished;
}

/** One version of the history, the web's line. */
export function versionLine(v: LegalVersionInfo, kind: LegalDocumentKind, isTranslation: boolean): string {
  const who = kind.startsWith('patient') ? 'patient' : 'staff';
  const parts = [
    `effective ${shortDate(v.effectiveAt)}, published ${shortDateTime(v.publishedAt)}${v.publishedBy ? ` by ${v.publishedBy}` : ''}`,
    `${v.agreements} ${who} agreement${v.agreements === 1 ? '' : 's'}`,
  ];
  if (v.requiresReacceptance) parts.push('staff asked to agree again');
  if (isTranslation && !v.translationChecked) parts.push('translation not checked');
  return parts.join(' · ');
}

/** The status line beside Save: unsaved, or who saved the draft when. */
export function draftStatusLine(dirty: boolean, detail: Pick<LegalDocumentDetail, 'updatedAt' | 'updatedBy'> | null): string {
  if (dirty) return 'Unsaved changes.';
  if (!detail?.updatedAt) return '';
  return `Draft saved ${shortDateTime(detail.updatedAt)}${detail.updatedBy ? ` by ${detail.updatedBy}` : ''}.`;
}
