// apps/mobile/src/utils/staffAgreements.ts
//
// Pure helpers for the staff legal documents (terms of service and privacy policy)
// the server publishes, and the agreement records the app sends back:
// - signup sends the version ids shown in the terms drawer (null = bundled/built-in text)
// - after an admin publishes with "staff must agree again", GET /api/user/agreements lists
//   what the user still has to agree to, and POST records it.

import type { LegalDocument } from '@firstline/shared/legal-content';
import type { PublishedLegalDocument } from '@firstline/shared/org';

export type StaffDocumentKind = 'staff_terms' | 'staff_privacy';

export const STAFF_DOCUMENT_KINDS: readonly StaffDocumentKind[] = ['staff_terms', 'staff_privacy'];

export type AgreementPlatform = 'ios' | 'android';

/** A staff document as the app shows it. `versionId` null = bundled or built-in text. */
export interface ShownStaffDocument {
  kind: StaffDocumentKind;
  versionId: string | null;
  version: number | null;
  content: LegalDocument;
  /** Where the text came from: the server, or the copy bundled with the app. */
  source: 'server' | 'bundled';
}

export interface PendingAgreement {
  kind: StaffDocumentKind;
  versionId: string;
  version: number;
}

const isStaffKind = (v: unknown): v is StaffDocumentKind =>
  v === 'staff_terms' || v === 'staff_privacy';

function isLegalDocument(v: unknown): v is LegalDocument {
  if (!v || typeof v !== 'object') return false;
  const d = v as Record<string, unknown>;
  return (
    typeof d.title === 'string' &&
    Array.isArray(d.sections) &&
    d.sections.every(
      (s) =>
        !!s &&
        typeof s === 'object' &&
        typeof (s as Record<string, unknown>).title === 'string' &&
        Array.isArray((s as Record<string, unknown>).content),
    )
  );
}

/**
 * Check a GET /api/org/legal/<kind> body. Returns null when it isn't the expected kind
 * or the content can't be rendered, so the caller falls back to the bundled text.
 */
export function parsePublishedLegalDocument(
  json: unknown,
  expectedKind: StaffDocumentKind,
): Pick<PublishedLegalDocument, 'versionId' | 'version' | 'content'> | null {
  if (!json || typeof json !== 'object') return null;
  const o = json as Record<string, unknown>;
  if (o.kind !== expectedKind || !isLegalDocument(o.content)) return null;
  const content = o.content as LegalDocument;
  return {
    versionId: typeof o.versionId === 'string' && o.versionId ? o.versionId : null,
    version: typeof o.version === 'number' ? o.version : null,
    content: {
      ...content,
      lastUpdated: typeof content.lastUpdated === 'string' ? content.lastUpdated : '',
      contactEmail: typeof content.contactEmail === 'string' ? content.contactEmail : '',
    },
  };
}

/** The `agreements` field of the signup request. */
export function buildSignupAgreements(
  shown: readonly Pick<ShownStaffDocument, 'kind' | 'versionId'>[],
  platform: AgreementPlatform,
): { staff_terms: string | null; staff_privacy: string | null; platform: AgreementPlatform } {
  const id = (kind: StaffDocumentKind) => shown.find((d) => d.kind === kind)?.versionId ?? null;
  return { staff_terms: id('staff_terms'), staff_privacy: id('staff_privacy'), platform };
}

/** Check a GET /api/user/agreements body. Anything unexpected reads as "nothing pending". */
export function parsePendingAgreements(json: unknown): PendingAgreement[] {
  if (!json || typeof json !== 'object') return [];
  const pending = (json as Record<string, unknown>).pending;
  if (!Array.isArray(pending)) return [];
  const out: PendingAgreement[] = [];
  for (const p of pending) {
    if (!p || typeof p !== 'object') continue;
    const r = p as Record<string, unknown>;
    if (!isStaffKind(r.kind) || typeof r.versionId !== 'string' || !r.versionId) continue;
    if (out.some((o) => o.kind === r.kind)) continue;
    out.push({
      kind: r.kind,
      versionId: r.versionId,
      version: typeof r.version === 'number' ? r.version : 0,
    });
  }
  // Terms first, then privacy, whatever order the server used.
  return out.sort(
    (a, b) => STAFF_DOCUMENT_KINDS.indexOf(a.kind) - STAFF_DOCUMENT_KINDS.indexOf(b.kind),
  );
}

/** Drop pending items the user agreed to moments ago (e.g. during signup on this device). */
export function withoutRecentlyAgreed(
  pending: readonly PendingAgreement[],
  agreedVersionIds: ReadonlySet<string>,
): PendingAgreement[] {
  return pending.filter((p) => !agreedVersionIds.has(p.versionId));
}

/**
 * The POST /api/user/agreements body. For each pending document, send the version the
 * user read: the one shown when the server returned a newer published version than the
 * pending one, otherwise the pending id. Kinds without a version id are left out, so the
 * server never records an agreement to the built-in text from this screen.
 */
export function buildAgreementBody(
  pending: readonly PendingAgreement[],
  shownVersionIds: Partial<Record<StaffDocumentKind, string | null>>,
  platform: AgreementPlatform,
): { staff_terms?: string; staff_privacy?: string; platform: AgreementPlatform } {
  const body: { staff_terms?: string; staff_privacy?: string; platform: AgreementPlatform } = {
    platform,
  };
  for (const p of pending) {
    body[p.kind] = shownVersionIds[p.kind] || p.versionId;
  }
  return body;
}

export function toAgreementPlatform(os: string): AgreementPlatform {
  return os === 'android' ? 'android' : 'ios';
}
