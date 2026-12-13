// lib/fhir/send/summary.ts
// The "Firstline summary" document (Kyle, Q17): one dated text document per sent patient, in the
// same category and through the same upload as notes (D6, O11), holding what OpenEMR can't take
// as records: the chief complaint (a health-concern Condition is stored as a medical problem,
// V10; Kyle, Q17 follow-up), family history (no FamilyMemberHistory there, O5) and smoking,
// alcohol and other drug use (social-history Observations are refused on write, O6).
//
// - A new dated copy goes only when the content changed since the copy last sent. The content
//   hash (`SUMMARY_HASH_PREFIX` + SHA-256 of the structured content, not of the rendered text, so
//   a wording change here never re-sends every summary) is stored as the link's version. The
//   chief complaint joins the hashed content only when there is one, so summaries sent before it
//   was added keep their hash and aren't sent again for nothing.
// - external_identifiers (resource type DocumentReference): local id = the patient-derived id
//   (`summaryLocalId`), external id = OpenEMR's document id, alt id = the file name (carries the
//   copy number), version = the content hash, last_synced_at = when it was sent.
// - File name: `Firstline summary <date sent> v<n>.txt`; earlier copies stay in OpenEMR (its API
//   can't replace or remove a document). Never change the pattern once shipped: a pull skips
//   these files by name (import/mapResource.ts), and a send finds its own copies by it.
// - Crash safety: before the upload the link is written as pending with the planned file name
//   and the content hash. A later send that finds a pending link lists the category: the planned
//   file there means the upload landed (adopt it; send a newer copy only if the content changed
//   since); not there means it never landed (upload again).
// - Empty (no chief complaint, family or social history): nothing goes. A summary sent earlier whose content was
//   cleared since gets one more copy saying nothing is recorded any more, so OpenEMR doesn't keep
//   showing history that Firstline no longer holds as current.
// - Never logs the text. Report reasons are content-free.

import { createHash } from "node:crypto";
import { CODE_SYSTEMS, formatMrn } from "@firstline/shared/clinical";
import { RemoteError, type OpenEmrApi } from "../remote/types";
import type { SendItemReport } from "../jobs/types";
import type { ListItemRowInput } from "../mappers/common";
import { SOCIAL_HISTORY_FIELDS } from "../mappers/socialHistory";
import { PATIENT_FIELD, patientFieldId } from "../ids";
import { parseTimestamp, toFhirDate } from "../dates";
import { clean } from "../text";
import type { Timestamp } from "../types";
import { documentCategoryPath, NOTE_MIME_TYPE, NOTE_REASONS } from "./notes";
import type { ExternalLink, LinkStore } from "./types";
import { pendingExternalId, SEND_RESOURCE_TYPE } from "./types";

/** The item kind in send reports. */
export const SUMMARY_KIND = "summary";

/** `external_identifiers.local_id` of a patient's summary (uuid v5 of `<patient id>:firstline-summary`). */
export function summaryLocalId(patientId: string): string {
  return patientFieldId(patientId, PATIENT_FIELD.firstlineSummary);
}

/** Version prefix of the stored hash; bump it only to re-send every summary on purpose. */
export const SUMMARY_HASH_PREFIX = "s1:";

export const SUMMARY_TITLE = "Firstline summary";

export const SUMMARY_INTRO =
  "Patient details recorded in Firstline that OpenEMR can't take as records: the chief complaint, " +
  "family history, and smoking, alcohol and other drug use. A new dated copy is sent whenever " +
  "this changes; earlier copies stay in OpenEMR.";

export const SUMMARY_CLEARED_TEXT =
  "No chief complaint, no family history and no smoking, alcohol or other drug use is recorded " +
  "in Firstline any more. Earlier copies of this summary are out of date.";

export const SUMMARY_REASONS = {
  newCopy: "Changed since the last summary: sent as a new dated copy; the earlier copy stays in OpenEMR",
  cleared: "Chief complaint, family and social history were cleared in Firstline: sent a new dated copy that says so",
  recovered: "Found in OpenEMR after an interrupted send; linked, not sent again",
} as const;

export interface SummaryFamilyLine {
  text: string;
  code: string | null;
  codeSystem: string | null;
  relation: string | null;
  since: string | null;
  inactive: boolean;
  note: string | null;
}

export interface FirstlineSummary {
  /** The chief complaint as typed, or null. */
  chiefComplaint: string | null;
  familyHistory: SummaryFamilyLine[];
  socialHistory: Array<{ label: string; value: string }>;
  empty: boolean;
  /** `SUMMARY_HASH_PREFIX` + SHA-256 (hex) of the content above. */
  hash: string;
}

export interface SummaryPatientInput {
  id: string;
  chiefComplaint?: string | null;
  smokeCount?: string | null;
  drinkCount?: string | null;
  otherDrugs?: string | null;
}

function byCreated(a: ListItemRowInput, b: ListItemRowInput): number {
  const ta = parseTimestamp(a.createdAt ?? null)?.getTime() ?? 0;
  const tb = parseTimestamp(b.createdAt ?? null)?.getTime() ?? 0;
  return ta - tb || a.id.localeCompare(b.id);
}

/** The summary's content for one patient. Removed (entered-in-error) rows never appear. */
export function buildFirstlineSummary(
  patient: SummaryPatientInput,
  listItems: readonly ListItemRowInput[],
): FirstlineSummary {
  const familyHistory = listItems
    .filter((i) => i.patientId === patient.id && i.kind === "family_history" && i.status !== "entered_in_error")
    .slice()
    .sort(byCreated)
    .map((i) => ({
      text: clean(i.text) ?? "",
      code: clean(i.code) ?? null,
      codeSystem: clean(i.code) ? (clean(i.codeSystem) ?? null) : null,
      relation: clean(i.relation) ?? null,
      since: clean(i.startDate) ?? null,
      inactive: i.status === "inactive",
      note: clean(i.note) ?? null,
    }))
    .filter((l) => l.text || l.code);
  const socialHistory = SOCIAL_HISTORY_FIELDS.flatMap(({ key, label }) => {
    const value = clean(patient[key] ?? null);
    return value ? [{ label, value }] : [];
  });
  const chiefComplaint = clean(patient.chiefComplaint ?? null) ?? null;
  // Only when set: the content of a summary without one hashes as it did before (no re-send).
  const content = chiefComplaint ? { familyHistory, socialHistory, chiefComplaint } : { familyHistory, socialHistory };
  const hash = SUMMARY_HASH_PREFIX + createHash("sha256").update(JSON.stringify(content), "utf8").digest("hex");
  return {
    chiefComplaint,
    familyHistory,
    socialHistory,
    empty: !chiefComplaint && !familyHistory.length && !socialHistory.length,
    hash,
  };
}

function codeLabel(system: string | null): string {
  if (system === CODE_SYSTEMS.icd10cm || system === CODE_SYSTEMS.icd10) return "ICD-10-CM";
  if (system === CODE_SYSTEMS.snomed) return "SNOMED CT";
  return "code";
}

function familyLine(l: SummaryFamilyLine): string {
  const head = [l.text, l.code ? `(${codeLabel(l.codeSystem)} ${l.code})` : null].filter(Boolean).join(" ");
  const parts = [
    head,
    l.relation ? `Relative: ${l.relation}` : null,
    l.since ? `Since: ${l.since}` : null,
    l.inactive ? "Marked inactive" : null,
    l.note ? `Note: ${l.note}` : null,
  ].filter((x): x is string => !!x);
  return `- ${parts.join(". ")}`;
}

export interface SummaryHeader {
  firstName?: string | null;
  lastName?: string | null;
  mrn?: number | string | null;
}

/** The file's text. Line breaks are `\n`; ends with one. */
export function summaryDocumentText(summary: FirstlineSummary, patient: SummaryHeader, sentOn: Timestamp): string {
  const name = [clean(patient.firstName), clean(patient.lastName)].filter(Boolean).join(" ");
  const mrn = typeof patient.mrn === "number" ? formatMrn(patient.mrn) : clean(patient.mrn ?? null);
  const head: string[] = [];
  if (name || mrn) head.push(`Patient: ${[name || null, mrn ? `record number ${mrn}` : null].filter(Boolean).join(", ")}`);
  head.push(SUMMARY_TITLE);
  const date = toFhirDate(sentOn);
  if (date) head.push(`Sent from Firstline on ${date}`);
  const parts = [head.join("\n"), SUMMARY_INTRO];
  if (summary.empty) parts.push(SUMMARY_CLEARED_TEXT);
  if (summary.chiefComplaint) parts.push(`Chief complaint\n${summary.chiefComplaint}`);
  if (summary.familyHistory.length) parts.push(`Family history\n${summary.familyHistory.map(familyLine).join("\n")}`);
  if (summary.socialHistory.length) {
    parts.push(`Smoking, alcohol and other drugs\n${summary.socialHistory.map((s) => `${s.label}: ${s.value}`).join("\n")}`);
  }
  return parts.join("\n\n") + "\n";
}

/** `Firstline summary <YYYY-MM-DD> v<n>.txt`. Never change once shipped. */
export function summaryFileName(sentOn: Timestamp, copy: number): string {
  if (!Number.isInteger(copy) || copy < 1) throw new Error("summaryFileName: copy >= 1");
  return `${SUMMARY_TITLE} ${toFhirDate(sentOn) ?? "undated"} v${copy}.txt`;
}

/** Matches every summary file name; group 1 is the copy number. */
export const SUMMARY_FILE = /^Firstline summary (?:\d{4}-\d{2}-\d{2}|undated) v(\d+)\.txt$/i;

export function summaryCopyNumber(fileName: string | null | undefined): number | null {
  const m = SUMMARY_FILE.exec(clean(fileName) ?? "");
  return m ? Number(m[1]) : null;
}

// ── What the plan decides ──

export type SummaryDecision =
  | { step: true; summary: FirstlineSummary; link: ExternalLink | null }
  | { step: false; report: SendItemReport | null };

/**
 * Upload, report unchanged, or nothing at all (nothing to summarise and none sent before). `links` are
 * this patient's summary links on the connected server (owned ones only matter).
 */
export function decideSummary(summary: FirstlineSummary, links: readonly ExternalLink[], localId: string): SummaryDecision {
  const link = links.find((l) => l.localId === localId && l.resourceType === SEND_RESOURCE_TYPE.summary && l.owned) ?? null;
  if (!link) return summary.empty ? { step: false, report: null } : { step: true, summary, link: null };
  if (link.pending) return { step: true, summary, link };
  if (link.version === summary.hash) return { step: false, report: { kind: SUMMARY_KIND, localId, outcome: "unchanged" } };
  // Cleared since the last copy (or a copy sent from an empty summary, then still empty): the
  // hash differs only when it really changed.
  return { step: true, summary, link };
}

// ── Sending (called by execute.ts once per patient, after the notes) ──

export interface SendSummaryArgs {
  api: OpenEmrApi;
  links: LinkStore;
  localId: string;
  /** OpenEMR's numeric patient id. */
  pid: string;
  patient: SummaryHeader;
  summary: FirstlineSummary;
  /** The owned link from the plan (possibly pending), or null for a first send. */
  link: ExternalLink | null;
  /** The connection's document category (normalised here, as for notes). */
  category: string;
  now: () => Date;
}

function item(localId: string, rest: Omit<SendItemReport, "kind" | "localId">): SendItemReport {
  return { kind: SUMMARY_KIND, localId, ...rest };
}

/**
 * Upload a new dated copy of the summary when needed. Throws RemoteError for auth and transient
 * failures (the caller retries by calling again: the pending link makes that safe).
 */
export async function sendSummary(args: SendSummaryArgs): Promise<SendItemReport> {
  const { api, links, localId, summary } = args;
  const category = documentCategoryPath(args.category);
  const type = SEND_RESOURCE_TYPE.summary;
  const now = args.now();
  // The link as stored now, not as planned: a retry inside the step must see the pending link
  // the try before it wrote.
  const stored = (await links.load([localId])).find((l) => l.resourceType === type && l.localId === localId && l.owned);
  const link = stored ?? args.link;
  let previous = link && !link.pending ? link : null;
  let listed = await api.listDocuments(args.pid, category);

  if (link?.pending) {
    const planned = link.altId;
    const doc = planned ? listed.find((d) => d.filename === planned) : undefined;
    const plannedCopy = summaryCopyNumber(planned) ?? 1;
    if (doc) {
      // The interrupted upload landed: adopt it with the content it was made from.
      await links.save(type, localId, { externalId: doc.id, altId: doc.filename, version: link.version, syncedAt: now });
      if (link.version === summary.hash) {
        return item(localId, { outcome: plannedCopy > 1 ? "updated" : "created", reason: SUMMARY_REASONS.recovered });
      }
      previous = { ...link, externalId: doc.id, altId: doc.filename, pending: false };
    } else {
      // Never landed. The newest copy listed is the latest one there; the content it was made
      // from isn't known any more (version null), so this send uploads a fresh copy.
      const before = listed
        .filter((d) => (summaryCopyNumber(d.filename) ?? 0) > 0)
        .sort((a, b) => (summaryCopyNumber(b.filename) ?? 0) - (summaryCopyNumber(a.filename) ?? 0))[0];
      previous = before
        ? { ...link, externalId: before.id, altId: before.filename, version: null, pending: false }
        : null;
    }
  }

  if (summary.empty && !previous) {
    await links.dropPending(type, localId);
    return item(localId, { outcome: "unchanged" });
  }

  const listedCopies = listed.map((d) => summaryCopyNumber(d.filename) ?? 0);
  const copy = Math.max(previous ? (summaryCopyNumber(previous.altId) ?? 1) + 1 : 1, Math.max(0, ...listedCopies) + 1);
  const fileName = summaryFileName(now, copy);

  /** Put the last good link back (or none) after an upload that didn't land. */
  async function restore() {
    if (previous && previous.externalId && !previous.externalId.startsWith("pending:")) {
      await links.save(type, localId, {
        externalId: previous.externalId,
        altId: previous.altId,
        version: previous.version,
        syncedAt: previous.lastSyncedAt ?? now,
      });
    } else {
      await links.dropPending(type, localId);
    }
  }

  await links.save(type, localId, { externalId: pendingExternalId(localId), altId: fileName, version: summary.hash, syncedAt: now });
  const body = new TextEncoder().encode(summaryDocumentText(summary, args.patient, now));
  try {
    await api.uploadDocument(args.pid, category, fileName, body, NOTE_MIME_TYPE);
  } catch (err) {
    if (err instanceof RemoteError && (err.kind === "validation" || err.kind === "version")) {
      await restore();
      return item(localId, { outcome: "not_sent", reason: NOTE_REASONS.refused(err.message) });
    }
    throw err; // the pending link stays: the next try lists the category first
  }
  // The upload answers no id, and a missing category still answers `true` (V13).
  const categoryExisted = listed.length > 0;
  listed = await api.listDocuments(args.pid, category);
  const doc = listed.find((d) => d.filename === fileName);
  if (!doc) {
    await restore();
    return categoryExisted
      ? item(localId, { outcome: "failed", reason: NOTE_REASONS.notListed })
      : item(localId, { outcome: "not_sent", reason: NOTE_REASONS.categoryMissing(category) });
  }
  await links.save(type, localId, { externalId: doc.id, altId: fileName, version: summary.hash, syncedAt: now });
  if (!previous) return item(localId, { outcome: "created" });
  return item(localId, { outcome: "updated", reason: summary.empty ? SUMMARY_REASONS.cleared : SUMMARY_REASONS.newCopy });
}
