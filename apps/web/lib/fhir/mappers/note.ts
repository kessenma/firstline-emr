// lib/fhir/mappers/note.ts
//
// A finished note → DocumentReference with the note as plain text (D6; fhir-mapping.md →
// Notes). Drafts are never exported: toFhir returns null for them. Call transcripts are labelled
// as unreviewed machine transcripts in the type, the description and the text's first lines.

import type { MapperContext } from "../jobs/types";
import type { DocumentReference, Timestamp } from "./fhirTypes";
import { toFhirDate, toFhirInstant } from "../dates";
import { clean } from "../text";
import {
  TRANSCRIPT_NOTICE,
  noteTitle,
  renderNoteText,
  type NoteTextInput,
} from "../notes/renderText";
import { displayReference, patientReference, resourceMeta } from "./common";
import { encounterReference } from "./encounter";

export interface NoteRowInput extends NoteTextInput {
  patientId: string;
  draft: boolean;
  /** The visit the note belongs to (Phase 4): `context.encounter`. */
  encounterId?: string | null;
  updatedAt?: Timestamp | null;
}

/** Category text of a call transcript, so nobody reads it as a clinician's note. */
export const TRANSCRIPT_CATEGORY_TEXT = "Machine transcript, not reviewed by a clinician";
export const NOTE_CATEGORY_TEXT = "Clinical note";

export function isTranscript(note: Pick<NoteRowInput, "noteType">): boolean {
  return note.noteType === "patient_call";
}

export function toFhir(row: NoteRowInput, ctx: MapperContext): DocumentReference | null {
  if (row.draft) return null;
  const transcript = isTranscript(row);
  const text = renderNoteText(row);
  const bytes = Buffer.from(text, "utf8");
  const title = noteTitle(row.noteType);
  const day = toFhirDate(row.date);

  const doc: DocumentReference = {
    resourceType: "DocumentReference",
    id: row.id,
    meta: resourceMeta(ctx, row.updatedAt),
    status: "current",
    docStatus: "final",
    type: { text: transcript ? `${title} (machine transcript, not reviewed)` : title },
    category: [{ text: transcript ? TRANSCRIPT_CATEGORY_TEXT : NOTE_CATEGORY_TEXT }],
    subject: patientReference(row.patientId),
    content: [
      {
        attachment: {
          contentType: "text/plain",
          data: bytes.toString("base64"),
          size: bytes.length,
          title: day ? `${title} ${day}` : title,
          ...(toFhirInstant(row.date) ? { creation: toFhirInstant(row.date) } : {}),
        },
      },
    ],
  };
  const date = toFhirInstant(row.date);
  if (date) doc.date = date;
  const author = displayReference(row.authorName);
  if (author) doc.author = [author];
  if (transcript) doc.description = TRANSCRIPT_NOTICE;
  else if (clean(row.attendingPhysicianName) && clean(row.attendingPhysicianName) !== clean(row.authorName)) {
    doc.description = `Attending physician: ${clean(row.attendingPhysicianName)}`;
  }
  const encounterId = clean(row.encounterId);
  if (encounterId) doc.context = { encounter: [encounterReference(encounterId)] };
  return doc;
}
