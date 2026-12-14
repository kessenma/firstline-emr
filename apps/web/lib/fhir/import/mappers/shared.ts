// lib/fhir/import/mappers/shared.ts
//
// Helpers every incoming clinical mapper uses: the intent shapes, dates, authors, patient
// references and length limits. Pure.

import type { Annotation, Reference, Resource } from "fhir/r4";
import type { ImportContext, WriteIntent } from "../../jobs/types";
import type { ListItemInput, ListItemKind } from "@firstline/shared/clinical";
import type {
  EncounterClass,
  EncounterStatus,
  ObservationCategory,
  ObservationComponent,
  ObservationStatus,
} from "@firstline/shared/visits";
import { LIST_ITEM_LIMITS } from "@firstline/shared/clinical";
import { parseFhirDate } from "../../dates";
import { parseReference } from "../../ids";
import { normalizeServerUrl } from "../../systems";
import { clean, cutText } from "../../text";
import { IMPORTED_FILE_MAX_BYTES, type ImportedFileType } from "../files";

export type ListItemIntent = Extract<WriteIntent, { kind: "list_item" }> & {
  /** Author name from the reference's `display`, used when no Practitioner resource names them. */
  authorDisplay?: string | null;
  /** The text is only the bare code; the import puts the code's name there when it knows it. */
  textFromCode?: boolean;
  /** Content-free notes for the report (aggregated; never per row). */
  notes?: string[];
  /** The resource id, when the resource says it came from this very server (own export). */
  ownId?: string;
  /**
   * A Condition recorded at a visit (encounter-diagnosis): the visit's external id, so the
   * planner can put the visit date in the note (the problem itself has no visit link).
   */
  encounterExternalId?: string;
  /**
   * A medicine order or prescription line this very server exported (MedicationRequest intent
   * order with our `meta.source`): matched when its row is still here, never made a medicine.
   */
  ownOrderLine?: boolean;
};

/** Fields shared by the visit-side intents (Phase 4). */
interface VisitRecordBase {
  externalId: string;
  /** External id of the patient. */
  patientExternalId: string;
  /** Practitioner id of the author, when the resource names one. */
  authorExternalId?: string;
  authorDisplay?: string | null;
  ownId?: string;
  warnings: string[];
  /** Content-free notes for the report (aggregated). */
  notes?: string[];
}

/** An incoming Encounter → a visit (`patient_encounters`, source import). */
export interface EncounterIntent extends VisitRecordBase {
  kind: "encounter";
  resourceType: "Encounter";
  encounter: {
    class: EncounterClass;
    status: Exclude<EncounterStatus, "entered_in_error">;
    /** ISO instant. */
    startAt: string;
    endAt: string | null;
    reasonText: string | null;
    note: string | null;
  };
}

/** An incoming vital sign or lab result → one `patient_observations` row. */
export interface ObservationIntent extends VisitRecordBase {
  kind: "observation";
  resourceType: "Observation";
  /** The visit it was measured at, when the resource names one. */
  encounterExternalId: string | null;
  observation: {
    category: ObservationCategory;
    codeSystem: string | null;
    code: string | null;
    codeDisplay: string | null;
    text: string;
    valueNum: number | null;
    unit: string | null;
    valueText: string | null;
    components: ObservationComponent[] | null;
    referenceRangeText: string | null;
    /** ISO instant. */
    effectiveAt: string;
    status: Exclude<ObservationStatus, "entered_in_error">;
    note: string | null;
  };
}

/** An incoming clinical note (inline text) → a finished `blank` note. */
export interface NoteIntent extends VisitRecordBase {
  kind: "note";
  resourceType: "DocumentReference";
  encounterExternalId: string | null;
  note: {
    /** ISO instant. */
    date: string;
    text: string;
  };
}

/** An incoming PDF or image (DocumentReference) → a patient file (`patient_media`, Q79). */
export interface FileIntent extends VisitRecordBase {
  kind: "file";
  resourceType: "DocumentReference";
  /** The visit the document names, when it names one. */
  encounterExternalId: string | null;
  file: {
    /** The type read from the bytes; null with a `problem`. */
    contentType: ImportedFileType | null;
    /** Bytes (0 when the file isn't here). */
    size: number;
    /** ISO instant: the document's date, else the import's. */
    date: string;
    /** The bytes as base64, until the plan step moves them to `stagedKey`. */
    data?: string;
    /** Object holding the bytes between preview and apply (files.ts → stagedFileKey). */
    stagedKey?: string;
    /** Why the file can't be added; still matched first (a file already here counts as such). */
    problem?: FileProblem;
  };
}

export type FileProblem =
  | "file_too_large"
  | "file_type"
  | "file_heic_not_converted"
  | "file_not_in_file"
  | "file_not_read";

export type VisitRecordIntent = EncounterIntent | ObservationIntent | NoteIntent;

export type PatientIntent = Extract<WriteIntent, { kind: "patient" }> & {
  /** Business identifiers worth keeping for matching (record numbers). */
  identifiers?: Array<{ system: string | null; value: string }>;
  ownId?: string;
};
export type PractitionerIntent = Extract<WriteIntent, { kind: "practitioner" }>;
export type SkipIntent = Extract<WriteIntent, { kind: "skip" }>;

/** Resource types the import doesn't take; counted in `report.notTaken`. */
export interface NotTaken {
  kind: "not_taken";
  resourceType: string;
}

export type ImportIntent =
  | PatientIntent
  | ListItemIntent
  | PractitionerIntent
  | VisitRecordIntent
  | FileIntent
  | SkipIntent;

/** Reason codes and their content-free messages. */
export const SKIP_REASONS = {
  entered_in_error: "Marked as entered in error in the file",
  refuted: "Marked as refuted in the file",
  not_done: "Marked as not done in the file",
  no_text: "Has no name or code",
  no_id: "Has no id, so a later import couldn't recognise it",
  no_patient: "Doesn't name a patient",
  patient_not_imported: "Its patient isn't part of this import",
  removed_here: "Removed in Firstline after an earlier import",
  already_on_chart: "Already on the patient's chart",
  sent_from_firstline: "Sent from Firstline earlier; not imported again",
  duplicate_in_file: "Appears twice in the file",
  no_date: "Has no full date",
  no_value: "Has no value in the file",
  panel: "A panel that only groups other measurements",
  computed: "Worked out from other measurements (BMI, average blood pressure); not imported",
  bp_part: "A systolic or diastolic value alone; blood pressure is taken as one reading",
  transcript: "A machine transcript of a video call; not imported",
  text_not_in_file: "The file doesn't hold the document's text",
  file_too_large: `Larger than the ${IMPORTED_FILE_MAX_BYTES / (1024 * 1024)} MB a patient file may be`,
  file_type: "Not a PDF or an image (JPEG, PNG, WebP, GIF); not imported",
  file_heic_not_converted: "An iPhone photo (HEIC) that couldn't be converted to JPEG; not imported",
  file_not_in_file: "The file holds only a link to the document; a pull from OpenEMR reads it",
  file_not_read: "OpenEMR didn't hand over the file during the pull",
  own_order_line: "A prescription or medicine order line from this server; not made a medicine",
} as const;
export type SkipReason = keyof typeof SKIP_REASONS;

/** Report notes the mappers raise (content-free, counted once per message). */
export const PARTIAL_DATE_NOTE =
  "Some dates were only a year or a month; left empty.";
export const TEXT_FROM_CODE_NOTE =
  "Some records had only a code; the code's name was used as the text.";
export const NO_NAME_NOTE =
  'Some surgeries had no name in the file; recorded as "Surgery (name not in the file)".';
export const VISIT_NOT_IN_FILE_NOTE =
  "Some measurements or notes named a visit that isn't in the file; kept without a visit.";
export const OTHER_CLASS_NOTE =
  "Some visits were of a kind Firstline doesn't list; recorded as in person, the kind in the visit's note.";
export const CUT_TEXT_NOTE = "Some texts were longer than Firstline keeps; the rest was cut.";
export const HEIC_CONVERTED_NOTE = "Some iPhone photos (HEIC) were converted to JPEG.";

export function skip(
  resourceType: string,
  reason: SkipReason,
  externalId?: string | null,
): SkipIntent {
  return {
    kind: "skip",
    resourceType,
    ...(externalId ? { externalId } : {}),
    reason,
    message: SKIP_REASONS[reason],
  };
}

/** `YYYY-MM-DD` from a FHIR date/dateTime as written; null for partial or invalid dates. */
export function dateOnly(value: string | null | undefined): string | null {
  const parsed = parseFhirDate(value);
  if (!parsed || parsed.precision !== "day") return null;
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(parsed.year, 4)}-${pad(parsed.month!)}-${pad(parsed.day!)}`;
}

/** True when a date was given but only to the year or month. */
export function isPartialDate(value: string | null | undefined): boolean {
  const parsed = parseFhirDate(value);
  return !!parsed && parsed.precision !== "day";
}

/** The patient id a `subject` / `patient` reference points at (relative, absolute or urn). */
export function patientRef(ref: Reference | null | undefined): string | null {
  const parsed = parseReference(ref ?? null);
  if (!parsed) return null;
  if (parsed.resourceType && parsed.resourceType !== "Patient") return null;
  return parsed.id;
}

export interface AuthorRef {
  /** Practitioner id, when the reference points at one. */
  externalId?: string;
  display?: string | null;
}

/** The first reference among `refs` that names a person (Practitioner reference or display). */
export function authorRef(
  ...refs: Array<Reference | null | undefined>
): AuthorRef | null {
  for (const ref of refs) {
    if (!ref) continue;
    const parsed = parseReference(ref);
    const display = clean(ref.display) ?? null;
    if (parsed?.resourceType === "Practitioner")
      return { externalId: parsed.id, display };
    if (parsed?.resourceType && parsed.resourceType !== "Practitioner") {
      // Patient, RelatedPerson, Organization… aren't staff.
      continue;
    }
    if (display) return { display };
  }
  return null;
}

/** Annotation texts joined by blank lines. */
export function annotationText(
  notes: Annotation[] | null | undefined,
): string | null {
  const parts = (notes ?? [])
    .map((n) => clean(n.text))
    .filter((t): t is string => !!t);
  return parts.length ? parts.join("\n\n") : null;
}

/** Joins non-empty note parts. */
export function joinNotes(
  ...parts: Array<string | null | undefined>
): string | null {
  const kept = parts
    .map((p) => clean(p ?? undefined))
    .filter((p): p is string => !!p);
  return kept.length ? kept.join("\n\n") : null;
}

/** Text cut to the list-item limit; anything cut off goes to the front of the note. */
export function fitText(
  text: string,
  note: string | null,
): { text: string; note: string | null } {
  const { head, rest } = cutText(text, LIST_ITEM_LIMITS.textMax);
  return { text: head, note: joinNotes(rest || null, note) };
}

/** A short field (reaction, dose, relation) cut to its column; the rest goes to the note. */
export function fitShort(
  value: string | null | undefined,
  label: string,
): { value: string | null; overflow: string | null } {
  const v = clean(value ?? undefined);
  if (!v) return { value: null, overflow: null };
  const { head, rest } = cutText(v, LIST_ITEM_LIMITS.shortFieldMax);
  return { value: head, overflow: rest ? `${label}: ${v}` : null };
}

/** Note cut to its limit. */
export function fitNote(note: string | null): string | null {
  if (!note) return null;
  return cutText(note, LIST_ITEM_LIMITS.noteMax, { ellipsis: "…" }).head;
}

/** The resource id when its `meta.source` is this server (a Firstline export coming back). */
export function ownIdOf(
  resource: Resource,
  ctx: ImportContext,
): string | undefined {
  const source = clean(resource.meta?.source);
  if (!source || !resource.id) return undefined;
  return normalizeServerUrl(source) === normalizeServerUrl(ctx.serverUrl)
    ? resource.id
    : undefined;
}

/** Builds a list-item intent, applying the length limits. */
export function listItemIntent(args: {
  resource: Resource;
  ctx: ImportContext;
  patientExternalId: string;
  kind: ListItemKind;
  text: string;
  textFromCode?: boolean;
  item: Omit<ListItemInput, "kind" | "text">;
  author: AuthorRef | null;
  warnings?: string[];
  notes?: string[];
}): ListItemIntent {
  const fitted = fitText(args.text, args.item.note ?? null);
  const item: ListItemInput = {
    ...args.item,
    kind: args.kind,
    text: fitted.text,
    note: fitNote(fitted.note),
  };
  if (item.code && item.code.length > 64) {
    // The code column holds 64 characters; a longer "code" is text, not a code.
    item.note = fitNote(joinNotes(item.note, `Code: ${item.code}`));
    item.code = null;
    item.codeSystem = null;
    item.codeDisplay = null;
  }
  if (
    item.codeSystem &&
    item.codeSystem.length > LIST_ITEM_LIMITS.shortFieldMax
  ) {
    item.codeSystem = null;
    item.code = null;
    item.codeDisplay = null;
  }
  const intent: ListItemIntent = {
    kind: "list_item",
    externalId: args.resource.id!,
    resourceType: args.resource.resourceType,
    patientExternalId: args.patientExternalId,
    item,
    warnings: args.warnings ?? [],
  };
  if (args.author?.externalId) intent.authorExternalId = args.author.externalId;
  if (args.author?.display) intent.authorDisplay = args.author.display;
  if (args.textFromCode) intent.textFromCode = true;
  if (args.notes?.length) intent.notes = args.notes;
  const own = ownIdOf(args.resource, args.ctx);
  if (own) intent.ownId = own;
  return intent;
}

/**
 * A full date or dateTime as an ISO instant; null when missing, invalid or coarser than a day.
 * A date alone is read as UTC midnight; a time without a zone (not valid FHIR) as UTC.
 */
export function instantOf(value: string | null | undefined): string | null {
  const parsed = parseFhirDate(value);
  if (!parsed || parsed.precision !== "day") return null;
  const v = value!.trim();
  const text =
    v.length === 10 ? `${v}T00:00:00Z` : /(Z|[+-]\d{2}:\d{2})$/.test(v) ? v : `${v}Z`;
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** The id an `Encounter/<id>` (or `urn:uuid:`) reference points at; null for anything else. */
export function encounterRef(ref: Reference | null | undefined): string | null {
  const parsed = parseReference(ref ?? null);
  if (!parsed) return null;
  if (parsed.resourceType && parsed.resourceType !== "Encounter") return null;
  return parsed.id;
}

/** Common first checks: an id and a patient. Returns a skip, or the patient id. */
export function precheck(
  resource: Resource,
  subject: Reference | null | undefined,
): SkipIntent | string {
  if (!clean(resource.id)) return skip(resource.resourceType, "no_id");
  const patient = patientRef(subject);
  if (!patient) return skip(resource.resourceType, "no_patient", resource.id);
  return patient;
}
