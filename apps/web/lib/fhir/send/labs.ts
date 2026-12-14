// lib/fhir/send/labs.ts
// A visit's lab results as one text document tied to the visit in OpenEMR (Q76, default: OpenEMR
// refuses lab Observations on write, O6). Uploaded like a note (same category and route, V13),
// with the visit's `eid` so the document sits inside the visit (V23).
//
// - File name: `Firstline labs <visit date> <first 8 of the visit id> v<n>.txt`. It matches the
//   Firstline note pattern, so a pull never imports it back (V16). Never change it once shipped.
// - external_identifiers (resource type DocumentReference): local id = uuid v5 of
//   `<visit id>:labs` (`labsLocalId`), external id = OpenEMR's document id, alt id = the file
//   name, version = `LABS_HASH_PREFIX` + SHA-256 of the structured results (not the rendered text,
//   so a wording change here never re-sends every document).
// - A new copy (`v2`, `v3`, …) only when that hash changed; earlier copies stay (OpenEMR can't
//   replace or remove a document, O11). A visit whose results were all removed after a send gets
//   one last copy saying so.
// - Crash safety as for the summary (summary.ts): a pending link with the planned file name and
//   hash is written before the upload; a later try that finds the file listed links it.
// - Never logs the text. Report reasons are content-free.

import { createHash } from "node:crypto";
import { formatMrn } from "@firstline/shared/clinical";
import { RemoteError, type OpenEmrApi } from "../remote/types";
import type { SendItemReport } from "../jobs/types";
import { parseTimestamp, toFhirDate } from "../dates";
import { clean } from "../text";
import { documentCategoryPath, NOTE_MIME_TYPE, NOTE_REASONS } from "./notes";
import type { ExternalLink, LinkStore } from "./types";
import { pendingExternalId, SEND_RESOURCE_TYPE } from "./types";
import { labsLocalId, visitDate, type SendEncounterRow, type SendObservationRow } from "./visits";

export const LABS_KIND = "lab_results";
export const LABS_HASH_PREFIX = "l1:";

export const LABS_INTRO =
  "Lab results recorded in Firstline for this visit. OpenEMR doesn't take lab results as records " +
  "over its API, so they are sent as this document. A new copy is sent whenever they change; " +
  "earlier copies stay in OpenEMR.";
export const LABS_CLEARED_TEXT = "The lab results of this visit were removed in Firstline. Earlier copies are out of date.";

export const LABS_REASONS = {
  newCopy: "Lab results changed since the last copy: sent as a new copy; the earlier one stays in OpenEMR",
  cleared: "Lab results were removed in Firstline: sent a new copy that says so",
  recovered: "Found in OpenEMR after an interrupted send; linked, not sent again",
  visitNotSent: "Not sent: the visit wasn't sent to OpenEMR, and lab results go only inside it",
  noVisit: "Not sent: lab results go to OpenEMR only inside a visit, and this one has none",
} as const;

export interface LabLine {
  label: string;
  code: string | null;
  value: string;
  range: string | null;
  at: string | null;
  note: string | null;
}

export interface LabsDocument {
  encounterId: string;
  date: string;
  lines: LabLine[];
  empty: boolean;
  hash: string;
}

function valueOf(o: SendObservationRow): string {
  if (typeof o.valueNum === "number" && Number.isFinite(o.valueNum)) {
    return [String(o.valueNum), clean(o.unit)].filter(Boolean).join(" ");
  }
  return clean(o.valueText) ?? "(no value)";
}

/** The document's content for one visit. Removed (entered-in-error) results never appear. */
export function buildLabsDocument(visit: Pick<SendEncounterRow, "id" | "startAt">, observations: readonly SendObservationRow[]): LabsDocument {
  const lines = observations
    .filter((o) => o.encounterId === visit.id && o.category === "laboratory" && o.status !== "entered_in_error")
    .slice()
    .sort((a, b) => {
      const ta = parseTimestamp(a.effectiveAt)?.getTime() ?? 0;
      const tb = parseTimestamp(b.effectiveAt)?.getTime() ?? 0;
      return ta - tb || a.id.localeCompare(b.id);
    })
    .map((o) => ({
      label: clean(o.text) ?? clean(o.codeDisplay) ?? "Lab result",
      code: clean(o.code) ? `${o.codeSystem === "http://loinc.org" ? "LOINC" : "code"} ${clean(o.code)}` : null,
      value: valueOf(o),
      range: clean(o.referenceRangeText) ?? null,
      at: toFhirDate(o.effectiveAt) ?? null,
      note: clean(o.note) ?? null,
    }));
  const hash = LABS_HASH_PREFIX + createHash("sha256").update(JSON.stringify(lines), "utf8").digest("hex");
  return { encounterId: visit.id, date: visitDate(visit), lines, empty: lines.length === 0, hash };
}

export interface LabsHeader {
  firstName?: string | null;
  lastName?: string | null;
  mrn?: number | string | null;
}

/** The file's text. Ends with a newline. */
export function labsDocumentText(doc: LabsDocument, patient: LabsHeader, sentOn: Date): string {
  const name = [clean(patient.firstName), clean(patient.lastName)].filter(Boolean).join(" ");
  const mrn = typeof patient.mrn === "number" ? formatMrn(patient.mrn) : clean(patient.mrn ?? null);
  const head: string[] = [];
  if (name || mrn) head.push(`Patient: ${[name || null, mrn ? `record number ${mrn}` : null].filter(Boolean).join(", ")}`);
  head.push(`Lab results, visit of ${doc.date}`);
  head.push(`Sent from Firstline on ${toFhirDate(sentOn)}`);
  const parts = [head.join("\n"), LABS_INTRO];
  if (doc.empty) parts.push(LABS_CLEARED_TEXT);
  else {
    parts.push(
      doc.lines
        .map((l) => {
          const extra = [l.range ? `reference range ${l.range}` : null, l.code, l.at && l.at !== doc.date ? `taken ${l.at}` : null]
            .filter(Boolean)
            .join("; ");
          return `- ${l.label}: ${l.value}${extra ? ` (${extra})` : ""}${l.note ? `\n  Note: ${l.note}` : ""}`;
        })
        .join("\n"),
    );
  }
  return parts.join("\n\n") + "\n";
}

/** `Firstline labs <date> <id8> v<n>.txt`. Never change once shipped. */
export function labsFileName(doc: Pick<LabsDocument, "encounterId" | "date">, copy: number): string {
  if (!Number.isInteger(copy) || copy < 1) throw new Error("labsFileName: copy >= 1");
  return `Firstline labs ${doc.date} ${doc.encounterId.replace(/-/g, "").slice(0, 8)} v${copy}.txt`;
}

/** Copy number of this visit's lab file name (any date), or null. */
export function labsCopyNumber(encounterId: string, fileName: string | null | undefined): number | null {
  const id8 = encounterId.replace(/-/g, "").slice(0, 8);
  const m = new RegExp(`^Firstline labs \\S+ ${id8} v(\\d+)\\.txt$`).exec(clean(fileName) ?? "");
  return m ? Number(m[1]) : null;
}

export type LabsDecision =
  | { step: true; doc: LabsDocument; link: ExternalLink | null }
  | { step: false; report: SendItemReport | null };

/** Upload, unchanged, or nothing (no results and none sent before). */
export function decideLabs(doc: LabsDocument, links: readonly ExternalLink[]): LabsDecision {
  const localId = labsLocalId(doc.encounterId);
  const link = links.find((l) => l.localId === localId && l.resourceType === SEND_RESOURCE_TYPE.lab_results && l.owned) ?? null;
  if (!link) return doc.empty ? { step: false, report: null } : { step: true, doc, link: null };
  if (link.pending) return { step: true, doc, link };
  if (link.version === doc.hash) return { step: false, report: { kind: LABS_KIND, localId, outcome: "unchanged" } };
  return { step: true, doc, link };
}

export interface SendLabsArgs {
  api: OpenEmrApi;
  links: LinkStore;
  pid: string;
  /** OpenEMR's visit number (`eid`), so the document sits inside the visit (V23). */
  eid: string;
  patient: LabsHeader;
  doc: LabsDocument;
  link: ExternalLink | null;
  category: string;
  now: () => Date;
}

/**
 * Upload a new copy when needed. Throws RemoteError for auth and transient failures (the caller
 * retries by calling again: the pending link makes that safe).
 */
export async function sendLabs(args: SendLabsArgs): Promise<SendItemReport> {
  const { api, links, doc } = args;
  const localId = labsLocalId(doc.encounterId);
  const type = SEND_RESOURCE_TYPE.lab_results;
  const category = documentCategoryPath(args.category);
  const now = args.now();
  const item = (rest: Omit<SendItemReport, "kind" | "localId">): SendItemReport => ({ kind: LABS_KIND, localId, ...rest });
  const stored = (await links.load([localId])).find((l) => l.resourceType === type && l.localId === localId && l.owned);
  const link = stored ?? args.link;
  let previous = link && !link.pending ? link : null;
  let listed = await api.listDocuments(args.pid, category);
  const copyOf = (name: string | null | undefined) => labsCopyNumber(doc.encounterId, name);

  if (link?.pending) {
    const planned = link.altId;
    const found = planned ? listed.find((d) => d.filename === planned) : undefined;
    if (found) {
      await links.save(type, localId, { externalId: found.id, altId: found.filename, version: link.version, syncedAt: now });
      if (link.version === doc.hash) {
        return item({ outcome: (copyOf(planned) ?? 1) > 1 ? "updated" : "created", reason: LABS_REASONS.recovered });
      }
      previous = { ...link, externalId: found.id, altId: found.filename, pending: false };
    } else {
      const newest = listed
        .filter((d) => (copyOf(d.filename) ?? 0) > 0)
        .sort((a, b) => (copyOf(b.filename) ?? 0) - (copyOf(a.filename) ?? 0))[0];
      previous = newest ? { ...link, externalId: newest.id, altId: newest.filename, version: null, pending: false } : null;
    }
  }

  if (doc.empty && !previous) {
    await links.dropPending(type, localId);
    return item({ outcome: "unchanged" });
  }

  const listedCopies = listed.map((d) => copyOf(d.filename) ?? 0);
  const copy = Math.max(previous ? (copyOf(previous.altId) ?? 1) + 1 : 1, Math.max(0, ...listedCopies) + 1);
  const fileName = labsFileName(doc, copy);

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

  await links.save(type, localId, { externalId: pendingExternalId(localId), altId: fileName, version: doc.hash, syncedAt: now });
  const body = new TextEncoder().encode(labsDocumentText(doc, args.patient, now));
  try {
    await api.uploadDocument(args.pid, category, fileName, body, NOTE_MIME_TYPE, { eid: args.eid });
  } catch (err) {
    if (err instanceof RemoteError && (err.kind === "validation" || err.kind === "version")) {
      await restore();
      return item({ outcome: "not_sent", reason: NOTE_REASONS.refused(err.message) });
    }
    throw err;
  }
  const categoryExisted = listed.length > 0;
  listed = await api.listDocuments(args.pid, category);
  const found = listed.find((d) => d.filename === fileName);
  if (!found) {
    await restore();
    return categoryExisted
      ? item({ outcome: "failed", reason: NOTE_REASONS.notListed })
      : item({ outcome: "not_sent", reason: NOTE_REASONS.categoryMissing(category) });
  }
  await links.save(type, localId, { externalId: found.id, altId: fileName, version: doc.hash, syncedAt: now });
  if (!previous) return item({ outcome: "created" });
  return item({ outcome: "updated", reason: doc.empty ? LABS_REASONS.cleared : LABS_REASONS.newCopy });
}
