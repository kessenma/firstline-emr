// lib/fhir/import/mappers/shared.ts
//
// Helpers every incoming clinical mapper uses: the intent shapes, dates, authors, patient
// references and length limits. Pure.

import type { Annotation, Reference, Resource } from "fhir/r4";
import type { ImportContext, WriteIntent } from "../../jobs/types";
import type { ListItemInput, ListItemKind } from "@firstline/shared/clinical";
import { LIST_ITEM_LIMITS } from "@firstline/shared/clinical";
import { parseFhirDate } from "../../dates";
import { parseReference } from "../../ids";
import { normalizeServerUrl } from "../../systems";
import { clean, cutText } from "../../text";

export type ListItemIntent = Extract<WriteIntent, { kind: "list_item" }> & {
  /** Author name from the reference's `display`, used when no Practitioner resource names them. */
  authorDisplay?: string | null;
  /** The text is only the bare code; the import puts the code's name there when it knows it. */
  textFromCode?: boolean;
  /** Content-free notes for the report (aggregated; never per row). */
  notes?: string[];
  /** The resource id, when the resource says it came from this very server (own export). */
  ownId?: string;
};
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
  sent_from_firstline: "A note Firstline sent earlier; not imported again",
  duplicate_in_file: "Appears twice in the file",
} as const;
export type SkipReason = keyof typeof SKIP_REASONS;

/** Report notes the mappers raise (content-free, counted once per message). */
export const PARTIAL_DATE_NOTE =
  "Some dates were only a year or a month; left empty.";
export const TEXT_FROM_CODE_NOTE =
  "Some records had only a code; the code's name was used as the text.";
export const NO_NAME_NOTE =
  'Some surgeries had no name in the file; recorded as "Surgery (name not in the file)".';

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
