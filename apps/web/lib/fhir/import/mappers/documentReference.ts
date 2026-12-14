// lib/fhir/import/mappers/documentReference.ts
//
// Incoming DocumentReference → a finished `blank` note (Q79; fhir-mapping.md → Import rules):
//
//   - with the text inline (`attachment.data`, a `text/*` type; OpenEMR clinical notes, E5): a
//     note with that text, the document's date, its author's name and its visit
//     (`context.encounter`);
//   - with only a link to its file (`url`; OpenEMR's uploaded documents): skipped, "the file
//     doesn't hold the document's text" (a pull fetches plain-text ones, P4-C);
//   - PDFs and images: counted, not imported;
//   - documents Firstline sent (file-name pattern, V16) and call transcripts: never imported.
//
// The note starts with the document's title when it has one, so the kind of note (progress
// note, discharge summary) isn't lost in a blank note.

import type { DocumentReference } from "fhir/r4";
import type { ImportContext } from "../../jobs/types";
import { clean, cutText } from "../../text";
import { TRANSCRIPT_CATEGORY_TEXT } from "../../mappers/note";
import { TRANSCRIPT_NOTICE } from "../../notes/renderText";
import {
  authorRef,
  CUT_TEXT_NOTE,
  encounterRef,
  instantOf,
  ownIdOf,
  precheck,
  skip,
  type NoteIntent,
  type SkipIntent,
} from "./shared";

/** Longest note text kept (characters); anything after it is cut with a report note. */
export const IMPORTED_NOTE_MAX = 100_000;

/** Report note when a document had no date and the import's own date was used. */
export const NO_NOTE_DATE_NOTE = "Some notes had no date; the day of the import was used.";

function isTranscriptDocument(doc: DocumentReference): boolean {
  if ((doc.category ?? []).some((c) => clean(c.text) === TRANSCRIPT_CATEGORY_TEXT)) return true;
  return clean(doc.description) === TRANSCRIPT_NOTICE;
}

function decode(data: string): string | null {
  try {
    const text = Buffer.from(data, "base64").toString("utf8");
    return text.includes("\u0000") ? null : text;
  } catch {
    return null;
  }
}

/** The document's kind as a title: type text or display, else the attachment's title. */
function titleOf(doc: DocumentReference, attachmentTitle: string | undefined): string | null {
  const type =
    clean(doc.type?.text) ??
    clean(
      doc.type?.coding?.find(
        (c) => clean(c.display) && clean(c.code) !== "UNK" && clean(c.display)?.toLowerCase() !== "unknown",
      )?.display,
    );
  return type ?? clean(attachmentTitle) ?? null;
}

export function documentReferenceFromFhir(
  doc: DocumentReference,
  ctx: ImportContext,
  now: () => Date = ctx.now,
): NoteIntent | SkipIntent {
  const checked = precheck(doc, doc.subject);
  if (typeof checked !== "string") return checked;
  const id = doc.id!;
  if (doc.status === "entered-in-error") return skip("DocumentReference", "entered_in_error", id);
  if (isTranscriptDocument(doc)) return skip("DocumentReference", "transcript", id);

  const contents = (doc.content ?? []).map((c) => c.attachment).filter(Boolean);
  const inline = contents.find(
    (a) => clean(a.data) && (clean(a.contentType)?.toLowerCase().startsWith("text/") ?? true),
  );
  if (!inline) {
    if (contents.some((a) => clean(a.data))) return skip("DocumentReference", "not_text", id);
    if (contents.some((a) => clean(a.url) && !/^text\//i.test(clean(a.contentType) ?? "text/")))
      return skip("DocumentReference", "not_text", id);
    return skip("DocumentReference", "text_not_in_file", id);
  }
  const decoded = decode(inline.data!);
  const body = clean(decoded?.replace(/\r\n?/g, "\n"));
  if (!body) return skip("DocumentReference", "no_text", id);

  const notes: string[] = [];
  const title = titleOf(doc, inline.title);
  const withTitle = title && !body.startsWith(title) ? `${title}\n\n${body}` : body;
  const { head, rest } = cutText(withTitle, IMPORTED_NOTE_MAX, { ellipsis: "…" });
  if (rest) notes.push(CUT_TEXT_NOTE);

  let date =
    instantOf(doc.date) ?? instantOf(inline.creation) ?? instantOf(doc.context?.period?.start);
  if (!date) {
    date = now().toISOString();
    notes.push(NO_NOTE_DATE_NOTE);
  }
  const author = authorRef(...(doc.author ?? []), doc.authenticator);

  const intent: NoteIntent = {
    kind: "note",
    resourceType: "DocumentReference",
    externalId: id,
    patientExternalId: checked,
    encounterExternalId: encounterRef(doc.context?.encounter?.[0]),
    note: { date, text: head },
    warnings: [],
  };
  if (author?.externalId) intent.authorExternalId = author.externalId;
  if (author?.display) intent.authorDisplay = author.display;
  if (notes.length) intent.notes = notes;
  const own = ownIdOf(doc, ctx);
  if (own) intent.ownId = own;
  return intent;
}

/** The Mapper interface name (jobs/types.ts → Mapper.fromFhir). */
export { documentReferenceFromFhir as fromFhir };
