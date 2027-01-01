// apps/mobile/src/utils/admin/legalDocumentsApi.ts
//
// The calls behind the phone's Legal Documents admin section (admin parity M6d), the web's
// routes and bodies:
//
//   GET  /api/admin/GET/legal-documents                     → { documents }
//   GET  /api/admin/GET/legal-documents?kind=&language=     → { document, values }
//   GET  /api/admin/GET/legal-documents?versionId=          → { version }
//   POST /api/admin/POST/legal-documents { kind, language, action, ... }
//        save → { ok } or 409 { conflict }; boilerplate, check → { ok };
//        publish → { version } or 4xx { message, problems }
//
// Publishing changes what every reader sees (and may ask every staff member to agree again);
// the screen asks first.

import type { ConsentCheckbox, LegalDocumentKind, PatientLanguage, PlaceholderValues } from '@firstline/shared/org';
import type { LegalDocument } from '@firstline/shared/legal-content';
import { orgAdminRequest, type OrgAdminResult } from './orgAdminRequest';
import { publishBody, type LegalDocumentDetail, type LegalDocumentSummary, type PublishChoice } from './legalDocuments';

const q = encodeURIComponent;

export async function loadLegalDocuments(): Promise<OrgAdminResult<LegalDocumentSummary[]>> {
  const result = await orgAdminRequest<{ documents?: LegalDocumentSummary[] }>(
    '/admin/GET/legal-documents',
    {},
    "Couldn't load the legal documents",
  );
  if (!result.ok) return result;
  return { ok: true, data: Array.isArray(result.data.documents) ? result.data.documents : [] };
}

export interface LegalDocumentLoad {
  document: LegalDocumentDetail;
  values: PlaceholderValues;
}

export async function loadLegalDocument(
  kind: LegalDocumentKind,
  language: PatientLanguage,
): Promise<OrgAdminResult<LegalDocumentLoad>> {
  const result = await orgAdminRequest<{ document?: LegalDocumentDetail; values?: PlaceholderValues }>(
    `/admin/GET/legal-documents?kind=${q(kind)}&language=${q(language)}`,
    {},
    "Couldn't load the document",
  );
  if (!result.ok) return result;
  if (!result.data.document) {
    return { ok: false, status: 200, message: "The server gave an answer the app doesn't understand.", body: null };
  }
  return { ok: true, data: { document: result.data.document, values: result.data.values ?? {} } };
}

export interface LegalVersionText {
  version: number;
  content: LegalDocument;
  checkboxes: ConsentCheckbox[];
}

export async function loadLegalVersion(versionId: string): Promise<OrgAdminResult<LegalVersionText>> {
  const result = await orgAdminRequest<{ version?: LegalVersionText }>(
    `/admin/GET/legal-documents?versionId=${q(versionId)}`,
    {},
    "Couldn't load that version",
  );
  if (!result.ok) return result;
  if (!result.data.version) {
    return { ok: false, status: 200, message: "The server gave an answer the app doesn't understand.", body: null };
  }
  return { ok: true, data: result.data.version };
}

function postAction<T>(
  kind: LegalDocumentKind,
  language: PatientLanguage,
  body: Record<string, unknown>,
  fallback: string,
): Promise<OrgAdminResult<T>> {
  return orgAdminRequest<T>(
    '/admin/POST/legal-documents',
    { method: 'POST', json: { kind, language, ...body } },
    fallback,
  );
}

export interface DraftConflict {
  updatedBy: string | null;
  updatedAt: string;
}

/** Someone else saved the draft since it was loaded (409 with `conflict`), or null. */
export function conflictOf(result: OrgAdminResult<unknown>): DraftConflict | null {
  if (result.ok || result.status !== 409) return null;
  const c = result.body?.conflict as Partial<DraftConflict> | undefined;
  if (!c || typeof c.updatedAt !== 'string') return null;
  return { updatedAt: c.updatedAt, updatedBy: typeof c.updatedBy === 'string' ? c.updatedBy : null };
}

/** The rules' reasons a publish was refused (`problems`), as sentences. */
export function problemsOf(result: OrgAdminResult<unknown>): string[] {
  if (result.ok) return [];
  const p = result.body?.problems;
  return Array.isArray(p) ? p.filter((x): x is string => typeof x === 'string') : [];
}

export function saveDraft(
  kind: LegalDocumentKind,
  language: PatientLanguage,
  draft: { markdown: string; checkboxes: ConsentCheckbox[]; expectedUpdatedAt: string | null; force: boolean },
): Promise<OrgAdminResult<{ ok?: boolean }>> {
  return postAction(kind, language, { action: 'save', ...draft }, 'Draft not saved');
}

export function startFromBoilerplate(
  kind: LegalDocumentKind,
  language: PatientLanguage,
): Promise<OrgAdminResult<{ ok?: boolean }>> {
  return postAction(kind, language, { action: 'boilerplate' }, "Couldn't load the boilerplate");
}

export function setTranslationChecked(
  kind: LegalDocumentKind,
  language: PatientLanguage,
  checked: boolean,
): Promise<OrgAdminResult<{ ok?: boolean }>> {
  return postAction(kind, language, { action: 'check', checked }, 'Not changed');
}

export function publishDocument(
  kind: LegalDocumentKind,
  language: PatientLanguage,
  choice: PublishChoice,
): Promise<OrgAdminResult<{ version?: number; versionId?: string }>> {
  return postAction(kind, language, publishBody(choice), 'Not published');
}
