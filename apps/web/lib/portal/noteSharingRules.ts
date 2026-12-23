// apps/web/lib/portal/noteSharingRules.ts
//
// The pure rules of sharing clinical notes with portal patients
// (docs/features/patient-portal/phases/14-shared-notes.md). No database here: lib/portal/
// noteShares.ts reads and writes, these decide.
//
//   may share     the organization switched sharing on, the patient's messages go to the portal,
//                 the note is published (not a draft) and of a kind a patient may read
//   share state   a note's newest `shared` / `unshared` entry in note_edits; a `shared` entry's
//                 snapshot is the version the patient reads
//   portal view   the shared snapshot as headed sections, text exactly as written
//
// Note text never leaves these helpers for anything but the portal and the staff chart: the
// author's notice and the record name the note's kind and date only (see authorNotice).

import type { PatientChannel, PortalTextKey } from "@firstline/shared/patient-portal";

/** Note kinds a patient may be shown. Call transcripts (`patient_call`) are unreviewed machine text. */
export const SHAREABLE_NOTE_TYPES = ["subjective", "procedure", "blank", "triage"] as const;
export type ShareableNoteType = (typeof SHAREABLE_NOTE_TYPES)[number];

export function isShareableNoteType(value: unknown): value is ShareableNoteType {
  return typeof value === "string" && (SHAREABLE_NOTE_TYPES as readonly string[]).includes(value);
}

/** Why a share is refused (409 `{code}`), or why the chart offers no Share button. */
export type ShareRefusal = "sharing_off" | "not_portal" | "draft" | "not_shareable";

/** Why a patient's chart offers no sharing at all (the first two refusals). */
export type ChartShareRefusal = Extract<ShareRefusal, "sharing_off" | "not_portal">;

export function chartShareRefusal(f: { sharingOn: boolean; channel: PatientChannel }): ChartShareRefusal | null {
  if (!f.sharingOn) return "sharing_off";
  if (f.channel !== "portal") return "not_portal";
  return null;
}

/** Null when this note may be shared now; else the reason, the chart-wide ones first. */
export function shareRefusal(f: {
  sharingOn: boolean;
  channel: PatientChannel;
  draft: boolean;
  noteType: string;
}): ShareRefusal | null {
  const chart = chartShareRefusal(f);
  if (chart) return chart;
  if (f.draft) return "draft";
  if (!isShareableNoteType(f.noteType)) return "not_shareable";
  return null;
}

/** Staff-facing words for each refusal (the chart and the route's answer). */
export const SHARE_REFUSAL_TEXT: Record<ShareRefusal | "not_shared", string> = {
  sharing_off: "Sharing notes with patients is turned off for this organization.",
  not_portal: "This patient doesn't use the patient portal, so notes can't be shared with them.",
  draft: "Only published notes can be shared. Publish the note first.",
  not_shareable: "Call transcripts can't be shared with patients.",
  not_shared: "This note isn't shared with the patient.",
};

/** One share or unshare entry of a note (a note_edits row of that kind). */
export interface ShareEntry {
  id: string;
  editType: "shared" | "unshared";
  editorId: string | null;
  editorName: string | null;
  createdAt: Date;
  contentSnapshot: unknown;
}

/**
 * The share now in force: the newest entry when it is a share, else null. Newest = latest
 * `createdAt`; equal times fall back to the order given (callers read newest first).
 */
export function currentShare(entries: readonly ShareEntry[]): ShareEntry | null {
  let newest: ShareEntry | null = null;
  for (const e of entries) {
    if (!newest || e.createdAt.getTime() > newest.createdAt.getTime()) newest = e;
  }
  return newest && newest.editType === "shared" ? newest : null;
}

/** JSON with object keys sorted, so two copies of the same note compare equal. */
export function stableJson(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(obj[k])}`).join(",")}}`;
}

/** True when the note's text differs from the version the patient was given. */
export function editedSinceShared(current: unknown, shared: unknown): boolean {
  return stableJson(current) !== stableJson(shared);
}

type DocKey = PortalTextKey<"documents">;

export const NOTE_KIND_TEXT: Record<ShareableNoteType, DocKey> = {
  subjective: "noteKindVisit",
  procedure: "noteKindProcedure",
  blank: "noteKindBrief",
  triage: "noteKindTriage",
};

/** One part of a shared note as the portal shows it: a heading (or none) and the text as written. */
export interface PortalNoteSection {
  heading: DocKey | null;
  text?: string;
  codes?: { code: string; description: string }[];
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

function codesOf(v: unknown): { code: string; description: string }[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((c) => ({ code: str((c as { code?: unknown })?.code), description: str((c as { description?: unknown })?.description) }))
    .filter((c) => c.code || c.description);
}

/**
 * The parts of a shared note, in the order the chart shows them, empty fields left out. Only
 * named fields are read: anything else in the stored JSON never reaches the patient.
 */
export function portalNoteSections(noteType: ShareableNoteType, content: unknown): PortalNoteSection[] {
  const c = (content && typeof content === "object" ? content : {}) as Record<string, unknown>;
  const parts: PortalNoteSection[] = [];
  const text = (heading: DocKey | null, value: unknown) => {
    const t = str(value);
    if (t) parts.push({ heading, text: t });
  };
  const codes = (heading: DocKey, value: unknown) => {
    const list = codesOf(value);
    if (list.length > 0) parts.push({ heading, codes: list });
  };
  switch (noteType) {
    case "subjective":
      text("noteSubjective", c.subjective);
      text("noteObjective", c.objective);
      text("noteAssessment", c.assessment);
      text("notePlan", c.plan);
      codes("noteDiagnosisCodes", c.icd10Codes);
      codes("noteProcedureCodes", c.cptCodes);
      break;
    case "procedure":
      text("noteProcedure", c.procedureName);
      text("noteDiagnosis", c.diagnosis);
      text("noteNotes", c.notes);
      text("notePlan", c.plan);
      codes("noteDiagnosisCodes", c.icd10Codes);
      codes("noteProcedureCodes", c.cptCodes);
      break;
    case "blank":
      text(null, c.noteField);
      break;
    case "triage":
      text("noteDetails", c.triageDetails);
      break;
  }
  return parts;
}

// ── Answers ──────────────────────────────────────────────────────────────────────────────

/** A shared note in the portal's Documents list. */
export interface PortalNoteSummary {
  id: string;
  kind: ShareableNoteType;
  /** Who wrote it (the note's author name), or null when unknown. */
  author: string | null;
  /** When the note was written (ISO). */
  writtenAt: string;
  /** When this version was shared (ISO). */
  sharedAt: string;
}

/** GET /api/portal/notes */
export interface PortalNotesAnswer {
  notes: PortalNoteSummary[];
}

/** GET /api/portal/notes/{id} */
export interface PortalNoteDetail extends PortalNoteSummary {
  sections: PortalNoteSection[];
}

/** A note's share as the staff chart shows it. */
export interface StaffNoteShare {
  noteId: string;
  /** The note_edits entry that holds the shared version. */
  versionId: string;
  sharedById: string | null;
  sharedByName: string | null;
  sharedAt: string;
  /** The note's text changed after this version was shared. */
  editedSinceShared: boolean;
}

/** GET /api/patient/{id}/note-shares */
export interface StaffNoteSharesAnswer {
  /** The organization switched sharing on. */
  sharingOn: boolean;
  /** Where this patient's messages go. */
  channel: PatientChannel;
  /** Null: Share is offered on published notes of shareable kinds. */
  refusal: ChartShareRefusal | null;
  /** Shares in force, by note id. */
  shares: Record<string, StaffNoteShare>;
}

/** Words for a note kind in staff texts (the chart's own labels). */
const STAFF_KIND: Record<string, string> = {
  subjective: "SOAP note",
  procedure: "procedure note",
  blank: "brief note",
  triage: "triage note",
  patient_call: "call transcript",
};

export function staffNoteKind(noteType: string): string {
  return STAFF_KIND[noteType] ?? "note";
}

/** 2026-12-12: a date with no time zone to misread. */
export function isoDay(at: Date): string {
  return Number.isNaN(at.getTime()) ? "unknown date" : at.toISOString().slice(0, 10);
}

/**
 * The author's notice when someone else shares their note. Names the note (kind and date) and
 * the sharer; never the note's text, and no patient name (the notice links to the chart).
 */
export function authorNotice(f: { sharerName: string; noteType: string; noteDate: Date }): {
  title: string;
  message: string;
} {
  const sharer = f.sharerName.trim() || "A colleague";
  return {
    title: "Your note was shared with a patient",
    message: `${sharer} shared your ${staffNoteKind(f.noteType)} of ${isoDay(f.noteDate)} with the patient in the portal.`,
  };
}

/** The chart access record's reason column for a share or unshare: which note, which version. */
export function chartAccessNoteReason(f: {
  noteType: string;
  noteDate: Date;
  noteId: string;
  versionId: string;
}): string {
  const kind = staffNoteKind(f.noteType);
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)} of ${isoDay(f.noteDate)} · note ${f.noteId} · version ${f.versionId}`;
}

/** The portal's address of a shared note. */
export const portalNotePage = (id: string) => `/portal/documents/notes/${encodeURIComponent(id)}`;

/** The portal API addresses of this phase (kept here: the shared route list is the lead's). */
export const PORTAL_NOTE_ROUTES = {
  list: "/api/portal/notes",
  one: (id: string) => `/api/portal/notes/${encodeURIComponent(id)}`,
} as const;

/** The staff API addresses of this phase. */
export const STAFF_NOTE_ROUTES = {
  shares: (patientId: string) => `/api/patient/${encodeURIComponent(patientId)}/note-shares`,
  share: (patientId: string, noteId: string) =>
    `/api/patient/${encodeURIComponent(patientId)}/notes/${encodeURIComponent(noteId)}/share`,
} as const;
