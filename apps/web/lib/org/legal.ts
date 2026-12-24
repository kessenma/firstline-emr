// apps/web/lib/org/legal.ts
//
// Legal documents: drafts, published versions, and who agreed to what
// (plan D4-D9). Published versions are never updated; publishing inserts a
// new one. Read published text through getPublishedLegalDocument() only.

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  BASE_LANGUAGE,
  LEGAL_DOCUMENT_KINDS,
  offeredPatientLanguages,
  toPatientLanguage,
  isPatientDocument,
  publishProblems,
  renderLegalDraft,
  type ConsentCheckbox,
  type LegalDocumentKind,
  type PatientLanguage,
  type PlaceholderValues,
  type PublishedLegalDocument,
} from "@firstline/shared/org";
import { getLegalTemplate } from "@firstline/shared/legal-content/templates";
import { isMachineWrittenPatientLanguage } from "@firstline/shared/constants/patientDraftLanguages";
import { db } from "@/db";
import {
  legalDocuments,
  legalDocumentVersions,
  patientConsents,
  userAgreements,
  users,
  type LegalDocumentRow,
  type LegalDocumentVersionRow,
} from "@/db/schema";
import { getOrgProfile, type OrgProfile } from "./profile";
import { codeListNoticesReminder, type CodeListNoticesReminder } from "./codeListNotices";

/** Date shown on the built-in documents (when the boilerplate was written). */
const BUILTIN_EFFECTIVE_AT = new Date("2026-12-01T00:00:00Z");

export function placeholderValues(profile: OrgProfile): PlaceholderValues {
  return {
    "org.name": profile.displayName,
    "org.legal_name": profile.legalName,
    "org.address": profile.address,
    "org.email": profile.contactEmail,
    "org.phone": profile.contactPhone,
    "org.website": profile.website,
  };
}

/** Languages a document kind exists in. */
export function languagesFor(kind: LegalDocumentKind): PatientLanguage[] {
  // The eight, and each draft language the server has switched on (PATIENT_DRAFT_LANGUAGES).
  return isPatientDocument(kind) ? offeredPatientLanguages() : [BASE_LANGUAGE];
}

/** Template id recorded with agreements to the built-in text. */
export function builtinTemplateId(kind: LegalDocumentKind): string {
  return getLegalTemplate(kind, BASE_LANGUAGE)!.templateId;
}

/**
 * Is the text shown machine-written and unchecked (D7, Q17)? A built-in text in a
 * machine-written language always is; a published one is unless an admin marked its
 * translation checked.
 */
function isDraftText(language: PatientLanguage, translationChecked: boolean | null): boolean {
  if (!isMachineWrittenPatientLanguage(language)) return false;
  return translationChecked !== true;
}

function builtinDocument(
  kind: LegalDocumentKind,
  requested: PatientLanguage,
  profile: OrgProfile,
): PublishedLegalDocument {
  const language = getLegalTemplate(kind, requested) ? requested : BASE_LANGUAGE;
  const template = getLegalTemplate(kind, language)!;
  const rendered = renderLegalDraft({
    kind,
    language,
    markdown: template.markdown,
    checkboxes: template.checkboxes,
    values: placeholderValues(profile),
    effectiveAt: BUILTIN_EFFECTIVE_AT,
    mode: "builtin",
  });
  return {
    kind,
    versionId: null,
    version: null,
    language,
    requestedLanguage: requested,
    content: rendered.content,
    checkboxes: rendered.checkboxes,
    effectiveAt: null,
    ...(isDraftText(language, null) ? { draftText: true } : {}),
  };
}

async function currentVersion(
  kind: LegalDocumentKind,
  language: PatientLanguage,
): Promise<LegalDocumentVersionRow | null> {
  const rows = await db
    .select({ version: legalDocumentVersions })
    .from(legalDocuments)
    .innerJoin(legalDocumentVersions, eq(legalDocumentVersions.id, legalDocuments.currentVersionId))
    .where(and(eq(legalDocuments.kind, kind), eq(legalDocuments.language, language)))
    .limit(1);
  return rows[0]?.version ?? null;
}

function fromVersion(
  kind: LegalDocumentKind,
  v: LegalDocumentVersionRow,
  language: PatientLanguage,
  requested: PatientLanguage,
): PublishedLegalDocument {
  return {
    kind,
    versionId: v.id,
    version: v.version,
    language,
    requestedLanguage: requested,
    content: v.content,
    checkboxes: v.checkboxes ?? [],
    effectiveAt: v.effectiveAt.toISOString(),
    ...(isDraftText(language, v.translationChecked) ? { draftText: true } : {}),
  };
}

/**
 * The text a reader should see: the published version in their language, else
 * the published English one, else the built-in boilerplate filled in with the
 * organization's details. Staff documents are English only.
 */
export async function getPublishedLegalDocument(
  kind: LegalDocumentKind,
  requested: PatientLanguage = BASE_LANGUAGE,
): Promise<PublishedLegalDocument> {
  const profile = await getOrgProfile();
  // A draft language that is switched off is read as English, also when a translation was
  // published while it was on. For every other language this changes nothing.
  requested = toPatientLanguage(requested);
  const language = isPatientDocument(kind) ? requested : BASE_LANGUAGE;
  try {
    const own = await currentVersion(kind, language);
    if (own) return fromVersion(kind, own, language, requested);
    if (language !== BASE_LANGUAGE) {
      const base = await currentVersion(kind, BASE_LANGUAGE);
      if (base) return fromVersion(kind, base, BASE_LANGUAGE, requested);
      // Nothing published at all: built-in text in the patient's language.
      return builtinDocument(kind, requested, profile);
    }
  } catch (error) {
    console.error(`[org] Could not read ${kind} (${language}):`, error);
  }
  return builtinDocument(kind, language, profile);
}

/**
 * Whether to remind admins that their own published staff terms lack the code list notices
 * (Q107; codeListNotices.ts). Nothing to remind while the built-in terms are in use.
 */
export async function getCodeListNoticesReminder(): Promise<CodeListNoticesReminder> {
  const own = await currentVersion("staff_terms", BASE_LANGUAGE);
  return codeListNoticesReminder(own ? own.markdown : null);
}

/** Current version ids of the staff documents, for the public profile. */
export async function getStaffDocumentVersionIds(): Promise<{
  staff_terms: string | null;
  staff_privacy: string | null;
}> {
  try {
    const rows = await db
      .select({ kind: legalDocuments.kind, id: legalDocuments.currentVersionId })
      .from(legalDocuments)
      .where(
        and(
          inArray(legalDocuments.kind, ["staff_terms", "staff_privacy"]),
          eq(legalDocuments.language, BASE_LANGUAGE),
        ),
      );
    const find = (k: string) => rows.find((r) => r.kind === k)?.id ?? null;
    return { staff_terms: find("staff_terms"), staff_privacy: find("staff_privacy") };
  } catch {
    return { staff_terms: null, staff_privacy: null };
  }
}

// ---------------------------------------------------------------------------
// Admin: overview, drafts, publishing
// ---------------------------------------------------------------------------

export type LegalStatus = "not_started" | "draft" | "published";

export interface LegalDocumentSummary {
  kind: LegalDocumentKind;
  language: PatientLanguage;
  status: LegalStatus;
  currentVersion: number | null;
  effectiveAt: string | null;
  /** Draft saved after the current version was published. */
  draftChanged: boolean;
  /** Translation published against an older English version. */
  olderThanBase: boolean;
  /** Non-English draft nobody has marked as checked by a native speaker. */
  translationChecked: boolean;
  /** Published text no longer matches the organization details (address changed...). */
  detailsChanged: boolean;
}

async function loadRows(): Promise<{
  docs: LegalDocumentRow[];
  versions: Map<string, LegalDocumentVersionRow>;
}> {
  const docs = await db.select().from(legalDocuments);
  const ids = docs.map((d) => d.currentVersionId).filter((x): x is string => !!x);
  const versions = new Map<string, LegalDocumentVersionRow>();
  if (ids.length > 0) {
    const rows = await db.select().from(legalDocumentVersions).where(inArray(legalDocumentVersions.id, ids));
    for (const r of rows) versions.set(r.id, r);
  }
  return { docs, versions };
}

function rerender(
  kind: LegalDocumentKind,
  language: PatientLanguage,
  v: LegalDocumentVersionRow,
  profile: OrgProfile,
) {
  return renderLegalDraft({
    kind,
    language,
    markdown: v.sourceMarkdown,
    checkboxes: v.sourceCheckboxes ?? [],
    values: placeholderValues(profile),
    effectiveAt: v.effectiveAt,
    mode: "publish",
  });
}

function detailsChanged(
  kind: LegalDocumentKind,
  language: PatientLanguage,
  v: LegalDocumentVersionRow,
  profile: OrgProfile,
): boolean {
  const r = rerender(kind, language, v, profile);
  return (
    r.markdown !== v.markdown ||
    JSON.stringify(r.checkboxes) !== JSON.stringify(v.checkboxes ?? [])
  );
}

export async function listLegalDocuments(): Promise<LegalDocumentSummary[]> {
  const profile = await getOrgProfile();
  const { docs, versions } = await loadRows();
  const out: LegalDocumentSummary[] = [];
  for (const kind of LEGAL_DOCUMENT_KINDS) {
    const baseDoc = docs.find((d) => d.kind === kind && d.language === BASE_LANGUAGE);
    for (const language of languagesFor(kind)) {
      const doc = docs.find((d) => d.kind === kind && d.language === language);
      const v = doc?.currentVersionId ? versions.get(doc.currentVersionId) : undefined;
      out.push({
        kind,
        language,
        status: v ? "published" : doc && doc.draftMarkdown.trim() !== "" ? "draft" : "not_started",
        currentVersion: v?.version ?? null,
        effectiveAt: v?.effectiveAt.toISOString() ?? null,
        // The draft differs from the text the current version was published from.
        draftChanged: !!(
          v &&
          doc &&
          (doc.draftMarkdown !== v.sourceMarkdown ||
            (kind === "patient_agreement" &&
              JSON.stringify(doc.draftCheckboxes ?? []) !== JSON.stringify(v.sourceCheckboxes ?? [])))
        ),
        olderThanBase:
          !!v && language !== BASE_LANGUAGE && v.baseVersionId !== (baseDoc?.currentVersionId ?? null),
        translationChecked: language === BASE_LANGUAGE || !!doc?.translationCheckedAt,
        detailsChanged: !!v && detailsChanged(kind, language, v, profile),
      });
    }
  }
  return out;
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
  /** True when the English version is published (needed before translations). */
  basePublished: boolean;
}

function fullName(u: { firstName: string | null; lastName: string | null; email: string | null } | null) {
  if (!u) return null;
  const n = `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim();
  return n || u.email;
}

async function userNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  const out = new Map<string, string>();
  if (unique.length === 0) return out;
  const rows = await db
    .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(inArray(users.id, unique));
  for (const r of rows) out.set(r.id, fullName(r) ?? r.id);
  return out;
}

async function findDoc(kind: LegalDocumentKind, language: PatientLanguage) {
  return (
    (await db.query.legalDocuments.findFirst({
      where: and(eq(legalDocuments.kind, kind), eq(legalDocuments.language, language)),
    })) ?? null
  );
}

export async function getLegalDocumentDetail(
  kind: LegalDocumentKind,
  language: PatientLanguage,
): Promise<LegalDocumentDetail> {
  const doc = await findDoc(kind, language);
  const versions = doc
    ? await db
        .select()
        .from(legalDocumentVersions)
        .where(eq(legalDocumentVersions.documentId, doc.id))
        .orderBy(desc(legalDocumentVersions.version))
    : [];
  const counts = new Map<string, number>();
  if (versions.length > 0) {
    const ids = versions.map((v) => v.id);
    const table = isPatientDocument(kind) ? patientConsents : userAgreements;
    const rows = await db
      .select({ id: table.versionId, n: sql<number>`count(*)::int` })
      .from(table)
      .where(inArray(table.versionId, ids))
      .groupBy(table.versionId);
    for (const r of rows) if (r.id) counts.set(r.id, r.n);
  }
  const names = await userNames([
    doc?.updatedBy ?? null,
    doc?.translationCheckedBy ?? null,
    ...versions.map((v) => v.publishedBy),
  ]);
  const base = language === BASE_LANGUAGE ? doc : await findDoc(kind, BASE_LANGUAGE);
  return {
    kind,
    language,
    draftMarkdown: doc?.draftMarkdown ?? "",
    draftCheckboxes: doc?.draftCheckboxes ?? [],
    templateId: doc?.templateId ?? null,
    translationChecked: language === BASE_LANGUAGE || !!doc?.translationCheckedAt,
    translationCheckedBy: doc?.translationCheckedBy ? names.get(doc.translationCheckedBy) ?? null : null,
    translationCheckedAt: doc?.translationCheckedAt?.toISOString() ?? null,
    updatedAt: doc?.updatedAt.toISOString() ?? null,
    updatedBy: doc?.updatedBy ? names.get(doc.updatedBy) ?? null : null,
    currentVersionId: doc?.currentVersionId ?? null,
    basePublished: !!base?.currentVersionId,
    versions: versions.map((v) => ({
      id: v.id,
      version: v.version,
      effectiveAt: v.effectiveAt.toISOString(),
      publishedAt: v.publishedAt.toISOString(),
      publishedBy: v.publishedBy ? names.get(v.publishedBy) ?? null : null,
      requiresReacceptance: v.requiresReacceptance,
      translationChecked: v.translationChecked,
      agreements: counts.get(v.id) ?? 0,
    })),
  };
}

export async function getLegalVersion(id: string): Promise<LegalDocumentVersionRow | null> {
  return (await db.query.legalDocumentVersions.findFirst({ where: eq(legalDocumentVersions.id, id) })) ?? null;
}

export class LegalDocumentError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
    public readonly problems: string[] = [],
  ) {
    super(message);
  }
}

const MAX_MARKDOWN = 100_000;
const MAX_CHECKBOXES = 12;

export function sanitizeCheckboxes(input: unknown): ConsentCheckbox[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, MAX_CHECKBOXES).flatMap((c, i) => {
    if (!c || typeof c !== "object") return [];
    const o = c as Record<string, unknown>;
    const text = typeof o.text === "string" ? o.text.trim().slice(0, 2000) : "";
    if (!text) return [];
    const key =
      typeof o.key === "string" && /^[a-z0-9_]{1,40}$/.test(o.key) ? o.key : `item_${i + 1}`;
    return [{ key, text, required: o.required !== false }];
  });
}

async function ensureDoc(kind: LegalDocumentKind, language: PatientLanguage): Promise<LegalDocumentRow> {
  const existing = await findDoc(kind, language);
  if (existing) return existing;
  await db.insert(legalDocuments).values({ kind, language }).onConflictDoNothing();
  return (await findDoc(kind, language))!;
}

function checkLanguage(kind: LegalDocumentKind, language: PatientLanguage) {
  if (!languagesFor(kind).includes(language)) {
    throw new LegalDocumentError("Staff documents are in English only.");
  }
}

export interface SaveDraftInput {
  markdown: string;
  checkboxes?: unknown;
  /** updatedAt the editor loaded; a newer save by someone else is a conflict. */
  expectedUpdatedAt?: string | null;
  force?: boolean;
}

export async function saveDraft(
  kind: LegalDocumentKind,
  language: PatientLanguage,
  input: SaveDraftInput,
  userId: string,
): Promise<{ conflict?: { updatedBy: string | null; updatedAt: string } }> {
  checkLanguage(kind, language);
  if (typeof input.markdown !== "string") throw new LegalDocumentError("Missing text.");
  if (input.markdown.length > MAX_MARKDOWN) throw new LegalDocumentError("The document is too long.");
  const doc = await ensureDoc(kind, language);
  if (
    !input.force &&
    input.expectedUpdatedAt !== undefined &&
    doc.updatedBy &&
    doc.updatedBy !== userId &&
    (input.expectedUpdatedAt === null || doc.updatedAt.getTime() > new Date(input.expectedUpdatedAt).getTime())
  ) {
    const names = await userNames([doc.updatedBy]);
    return { conflict: { updatedBy: names.get(doc.updatedBy) ?? null, updatedAt: doc.updatedAt.toISOString() } };
  }
  await db
    .update(legalDocuments)
    .set({
      draftMarkdown: input.markdown,
      draftCheckboxes: kind === "patient_agreement" ? sanitizeCheckboxes(input.checkboxes) : [],
      updatedBy: userId,
      updatedAt: new Date(),
    })
    .where(eq(legalDocuments.id, doc.id));
  return {};
}

/** Replace the draft with the boilerplate. Translations start as not checked. */
export async function startFromBoilerplate(
  kind: LegalDocumentKind,
  language: PatientLanguage,
  userId: string,
): Promise<void> {
  checkLanguage(kind, language);
  const template = getLegalTemplate(kind, language);
  if (!template) throw new LegalDocumentError("There is no boilerplate for this document.");
  const doc = await ensureDoc(kind, language);
  await db
    .update(legalDocuments)
    .set({
      draftMarkdown: template.markdown,
      draftCheckboxes: template.checkboxes,
      templateId: template.templateId,
      translationCheckedBy: null,
      translationCheckedAt: null,
      updatedBy: userId,
      updatedAt: new Date(),
    })
    .where(eq(legalDocuments.id, doc.id));
}

export async function setTranslationChecked(
  kind: LegalDocumentKind,
  language: PatientLanguage,
  checked: boolean,
  userId: string,
): Promise<void> {
  checkLanguage(kind, language);
  if (language === BASE_LANGUAGE) return;
  const doc = await ensureDoc(kind, language);
  await db
    .update(legalDocuments)
    .set({
      translationCheckedBy: checked ? userId : null,
      translationCheckedAt: checked ? new Date() : null,
    })
    .where(eq(legalDocuments.id, doc.id));
}

export interface PublishInput {
  effectiveAt?: string | null;
  requiresReacceptance?: boolean;
  /** Required to publish a translation no native speaker has checked. */
  confirmUnchecked?: boolean;
}

async function insertVersion(
  doc: LegalDocumentRow,
  kind: LegalDocumentKind,
  language: PatientLanguage,
  source: { markdown: string; checkboxes: ConsentCheckbox[] },
  input: PublishInput,
  translationChecked: boolean,
  userId: string,
): Promise<LegalDocumentVersionRow> {
  const profile = await getOrgProfile();
  const effectiveAt = input.effectiveAt ? new Date(input.effectiveAt) : new Date();
  if (Number.isNaN(effectiveAt.getTime())) throw new LegalDocumentError("Invalid effective date.");
  const rendered = renderLegalDraft({
    kind,
    language,
    markdown: source.markdown,
    checkboxes: source.checkboxes,
    values: placeholderValues(profile),
    effectiveAt,
    mode: "publish",
  });
  const problems = publishProblems(kind, rendered, source.markdown);
  if (problems.length > 0) throw new LegalDocumentError("This document can't be published yet.", 400, problems);

  let baseVersionId: string | null = null;
  if (language !== BASE_LANGUAGE) {
    const base = await findDoc(kind, BASE_LANGUAGE);
    if (!base?.currentVersionId) {
      throw new LegalDocumentError("Publish the English version first.", 400, [
        "Translations are published after the English version.",
      ]);
    }
    baseVersionId = base.currentVersionId;
  }

  return db.transaction(async (tx) => {
    // Lock the document row so two publishes can't take the same number.
    await tx.execute(sql`SELECT id FROM legal_documents WHERE id = ${doc.id} FOR UPDATE`);
    const [{ max }] = await tx
      .select({ max: sql<number>`coalesce(max(${legalDocumentVersions.version}), 0)::int` })
      .from(legalDocumentVersions)
      .where(eq(legalDocumentVersions.documentId, doc.id));
    const [version] = await tx
      .insert(legalDocumentVersions)
      .values({
        documentId: doc.id,
        version: max + 1,
        markdown: rendered.markdown,
        sourceMarkdown: source.markdown,
        sourceCheckboxes: source.checkboxes,
        content: rendered.content,
        checkboxes: rendered.checkboxes,
        requiresReacceptance: !isPatientDocument(kind) && input.requiresReacceptance === true,
        translationChecked,
        baseVersionId,
        effectiveAt,
        publishedBy: userId,
      })
      .returning();
    await tx
      .update(legalDocuments)
      .set({ currentVersionId: version.id })
      .where(eq(legalDocuments.id, doc.id));
    return version;
  });
}

export async function publishDraft(
  kind: LegalDocumentKind,
  language: PatientLanguage,
  input: PublishInput,
  userId: string,
): Promise<LegalDocumentVersionRow> {
  checkLanguage(kind, language);
  const doc = await findDoc(kind, language);
  if (!doc || doc.draftMarkdown.trim() === "") throw new LegalDocumentError("There is no draft to publish.");
  const translationChecked = language === BASE_LANGUAGE || !!doc.translationCheckedAt;
  if (!translationChecked && !input.confirmUnchecked) {
    throw new LegalDocumentError("This translation hasn't been checked.", 409, [
      "This translation was generated, not checked by a native speaker. Confirm to publish it anyway.",
    ]);
  }
  return insertVersion(
    doc,
    kind,
    language,
    { markdown: doc.draftMarkdown, checkboxes: doc.draftCheckboxes ?? [] },
    input,
    translationChecked,
    userId,
  );
}

/**
 * Publish again every document whose published text no longer matches the
 * organization's details, from the text that was published (not the draft).
 */
export async function republishWithNewDetails(userId: string): Promise<number> {
  const profile = await getOrgProfile();
  const { docs, versions } = await loadRows();
  // English first, so translations point at the new English version.
  const ordered = [...docs].sort((a, b) =>
    a.language === BASE_LANGUAGE ? -1 : b.language === BASE_LANGUAGE ? 1 : 0,
  );
  let count = 0;
  for (const doc of ordered) {
    const v = doc.currentVersionId ? versions.get(doc.currentVersionId) : undefined;
    const kind = doc.kind as LegalDocumentKind;
    const language = doc.language as PatientLanguage;
    if (!v || !detailsChanged(kind, language, v, profile)) continue;
    await insertVersion(
      doc,
      kind,
      language,
      { markdown: v.sourceMarkdown, checkboxes: v.sourceCheckboxes ?? [] },
      { effectiveAt: new Date().toISOString(), requiresReacceptance: false },
      v.translationChecked,
      userId,
    );
    count++;
  }
  return count;
}

// ---------------------------------------------------------------------------
// Agreements
// ---------------------------------------------------------------------------

export type StaffKind = "staff_terms" | "staff_privacy";
export const STAFF_KINDS: StaffKind[] = ["staff_terms", "staff_privacy"];

export interface PendingStaffDocument {
  kind: StaffKind;
  versionId: string;
  version: number;
}

/**
 * Staff documents the user must agree to again: the current version, when a
 * version requiring re-acceptance was published and the user hasn't agreed to
 * it or anything newer.
 */
export async function getPendingStaffAgreements(userId: string): Promise<PendingStaffDocument[]> {
  const out: PendingStaffDocument[] = [];
  for (const kind of STAFF_KINDS) {
    const doc = await findDoc(kind, BASE_LANGUAGE);
    if (!doc?.currentVersionId) continue;
    const versions = await db
      .select()
      .from(legalDocumentVersions)
      .where(eq(legalDocumentVersions.documentId, doc.id))
      .orderBy(desc(legalDocumentVersions.version));
    const current = versions.find((v) => v.id === doc.currentVersionId);
    const required = versions.find((v) => v.requiresReacceptance);
    if (!current || !required) continue;
    const okIds = versions.filter((v) => v.version >= required.version).map((v) => v.id);
    const agreed = await db
      .select({ id: userAgreements.id })
      .from(userAgreements)
      .where(and(eq(userAgreements.userId, userId), inArray(userAgreements.versionId, okIds)))
      .limit(1);
    if (agreed.length === 0) out.push({ kind, versionId: current.id, version: current.version });
  }
  return out;
}

export type AgreementPlatform = "web" | "ios" | "android" | "unknown";

/**
 * Record a staff member's agreement to the documents they were shown.
 * `versionIds` may hold null for a document that only had the built-in text.
 * Unknown or non-staff version ids are ignored.
 */
export async function recordStaffAgreements(
  userId: string,
  shown: Partial<Record<StaffKind, string | null>>,
  platform: AgreementPlatform,
): Promise<number> {
  let n = 0;
  for (const kind of STAFF_KINDS) {
    if (!(kind in shown)) continue;
    const versionId = shown[kind] ?? null;
    if (versionId) {
      const rows = await db
        .select({ id: legalDocumentVersions.id })
        .from(legalDocumentVersions)
        .innerJoin(legalDocuments, eq(legalDocuments.id, legalDocumentVersions.documentId))
        .where(and(eq(legalDocumentVersions.id, versionId), eq(legalDocuments.kind, kind)))
        .limit(1);
      if (rows.length === 0) continue;
      const inserted = await db
        .insert(userAgreements)
        .values({ userId, versionId, kind, platform })
        .onConflictDoNothing()
        .returning({ id: userAgreements.id });
      n += inserted.length;
    } else {
      // Built-in text: one record per user and template is enough.
      const templateId = builtinTemplateId(kind);
      const existing = await db
        .select({ id: userAgreements.id })
        .from(userAgreements)
        .where(and(eq(userAgreements.userId, userId), eq(userAgreements.kind, kind), eq(userAgreements.templateId, templateId)))
        .limit(1);
      if (existing.length > 0) continue;
      await db.insert(userAgreements).values({ userId, versionId: null, kind, templateId, platform });
      n++;
    }
  }
  return n;
}

export interface PatientConsentInput {
  versionId: string | null;
  language: PatientLanguage;
  checked: string[];
}

/**
 * Check what the intake form sent against the agreement that was shown.
 * Returns the problem as a sentence, or null when it is fine.
 */
export async function checkPatientConsent(input: PatientConsentInput): Promise<string | null> {
  let checkboxes: ConsentCheckbox[];
  if (input.versionId) {
    const rows = await db
      .select({ v: legalDocumentVersions, kind: legalDocuments.kind })
      .from(legalDocumentVersions)
      .innerJoin(legalDocuments, eq(legalDocuments.id, legalDocumentVersions.documentId))
      .where(eq(legalDocumentVersions.id, input.versionId))
      .limit(1);
    if (rows.length === 0 || rows[0].kind !== "patient_agreement") return "Unknown agreement version.";
    checkboxes = rows[0].v.checkboxes ?? [];
  } else {
    // Built-in agreement: only valid while nothing is published in that language or English.
    const shown = await getPublishedLegalDocument("patient_agreement", input.language);
    if (shown.versionId) return "The agreement changed. Please reload the page.";
    checkboxes = shown.checkboxes;
  }
  const missing = checkboxes.filter((c) => c.required && !input.checked.includes(c.key));
  if (missing.length > 0) return "Please tick every required box.";
  return null;
}

/**
 * Was the consent given on a machine-written text no person checked (D7, Q17)? Worked out on
 * the server from the version (or the built-in text) the form names, never taken from the form.
 */
export async function consentDraftText(input: PatientConsentInput): Promise<boolean> {
  if (input.versionId) {
    const rows = await db
      .select({ language: legalDocuments.language, checked: legalDocumentVersions.translationChecked })
      .from(legalDocumentVersions)
      .innerJoin(legalDocuments, eq(legalDocuments.id, legalDocumentVersions.documentId))
      .where(eq(legalDocumentVersions.id, input.versionId))
      .limit(1);
    if (rows.length === 0) return false;
    return isDraftText(toPatientLanguage(rows[0].language), rows[0].checked);
  }
  const shown = getLegalTemplate("patient_agreement", input.language) ? input.language : BASE_LANGUAGE;
  return isDraftText(shown, null);
}

export async function recordPatientConsent(
  patientId: string,
  input: PatientConsentInput,
  intakeTokenId: string | null,
): Promise<void> {
  const draftText = await consentDraftText(input);
  await db.insert(patientConsents).values({
    patientId,
    versionId: input.versionId,
    templateId: input.versionId ? null : builtinTemplateId("patient_agreement"),
    language: input.language,
    checked: input.checked,
    intakeTokenId,
    draftText,
  });
}

export interface PatientConsentSummary {
  acceptedAt: string;
  language: string;
  /** Given on a machine-written text no person checked (D7). */
  draftText: boolean;
  version: number | null;
  versionId: string | null;
  checked: string[];
}

export async function getPatientConsents(patientId: string): Promise<PatientConsentSummary[]> {
  const rows = await db
    .select({ c: patientConsents, version: legalDocumentVersions.version })
    .from(patientConsents)
    .leftJoin(legalDocumentVersions, eq(legalDocumentVersions.id, patientConsents.versionId))
    .where(eq(patientConsents.patientId, patientId))
    .orderBy(desc(patientConsents.acceptedAt));
  return rows.map((r) => ({
    acceptedAt: r.c.acceptedAt.toISOString(),
    language: r.c.language,
    draftText: r.c.draftText ?? false,
    version: r.version ?? null,
    versionId: r.c.versionId,
    checked: r.c.checked ?? [],
  }));
}
