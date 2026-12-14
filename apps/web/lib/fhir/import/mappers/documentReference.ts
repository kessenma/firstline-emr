// lib/fhir/import/mappers/documentReference.ts
//
// Incoming DocumentReference → a finished `blank` note (Q79; fhir-mapping.md → Import rules):
//
//   - with the text inline (`attachment.data`, a `text/*` type; OpenEMR clinical notes, E5): a
//     note with that text, the document's date, its author's name and its visit
//     (`context.encounter`);
//   - with only a link to its file (`url`; OpenEMR's uploaded documents): plain text is skipped,
//     "the file doesn't hold the document's text" (a pull fetches plain-text ones, P4-C);
//   - PDFs and images (the type read from the bytes, files.ts) become patient files (Q79): with
//     the bytes inline (`attachment.data`; a pull puts linked ones there), else skipped with the
//     reason (too large, another type, only a link, not handed over by OpenEMR); iPhone photos
//     (HEIC) arrive here already converted to JPEG by the plan step (heic.ts, Q104);
//   - documents Firstline sent (file-name pattern, V16) and call transcripts: never imported.
//
// The note starts with the document's title when it has one, so the kind of note (progress
// note, discharge summary) isn't lost in a blank note.

import type { Attachment, DocumentReference } from "fhir/r4";
import type { ImportContext } from "../../jobs/types";
import { clean, cutText } from "../../text";
import { TRANSCRIPT_CATEGORY_TEXT } from "../../mappers/note";
import { TRANSCRIPT_NOTICE } from "../../notes/renderText";
import {
  FILE_REPORT_TYPE,
  IMPORTED_FILE_MAX_BYTES,
  mayBeFile,
  PULL_FILE_STATUS_URL,
  sniffFileType,
  type ImportedFileType,
} from "../files";
import { CONVERTED_FROM_URL, isHeic } from "../heic";
import {
  authorRef,
  CUT_TEXT_NOTE,
  encounterRef,
  HEIC_CONVERTED_NOTE,
  instantOf,
  ownIdOf,
  precheck,
  skip,
  type FileIntent,
  type FileProblem,
  type NoteIntent,
  type SkipIntent,
} from "./shared";

/** Longest note text kept (characters); anything after it is cut with a report note. */
export const IMPORTED_NOTE_MAX = 100_000;

/** Report note when a document had no date and the import's own date was used. */
export const NO_NOTE_DATE_NOTE = "Some notes had no date; the day of the import was used.";

/** The same for patient files. */
export const NO_FILE_DATE_NOTE = "Some files had no date; the day of the import was used.";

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

/**
 * A document that isn't plain text (Q79): a PDF or an image becomes a patient file. The bytes
 * decide the type (files.ts); too large, another type, or only a link (the pull reads linked
 * files and says on the attachment when it couldn't) give a reason instead. The planner still
 * matches the document first, so a file already here counts as such whatever the reason.
 */
function fileIntent(
  doc: DocumentReference,
  ctx: ImportContext,
  patientExternalId: string,
  contents: Attachment[],
  bytesOf: (a: Attachment) => Buffer,
  now: () => Date,
): FileIntent | SkipIntent {
  const id = doc.id!;
  const withData = contents.find((a) => clean(a.data));
  let problem: FileProblem | undefined;
  let contentType: ImportedFileType | null = null;
  let size = 0;
  let data: string | undefined;
  let attachment = withData;
  if (withData) {
    const bytes = bytesOf(withData);
    size = bytes.byteLength;
    contentType = sniffFileType(bytes);
    if (size > IMPORTED_FILE_MAX_BYTES) problem = "file_too_large";
    // A HEIC photo still here is one the plan step couldn't convert (heic.ts).
    else if (!contentType) problem = isHeic(bytes) ? "file_heic_not_converted" : "file_type";
    else data = withData.data!;
  } else {
    const linked = contents.filter((a) => clean(a.url));
    if (linked.some((a) => /^text\//i.test(clean(a.contentType) ?? ""))) {
      return skip("DocumentReference", "text_not_in_file", id);
    }
    attachment = linked.find((a) => mayBeFile(a.contentType));
    if (!attachment) {
      // Nothing linked that could be a PDF or an image (e.g. a word-processor file), or nothing at all.
      if (!linked.length) return skip("DocumentReference", "text_not_in_file", id);
      return skip(FILE_REPORT_TYPE, "file_type", id);
    }
    const status = attachment.extension?.find((e) => e.url === PULL_FILE_STATUS_URL)?.valueCode;
    problem = status === "too_large" ? "file_too_large" : status === "not_read" ? "file_not_read" : "file_not_in_file";
    size = typeof attachment.size === "number" ? attachment.size : 0;
  }

  const notes: string[] = [];
  if (data && withData?.extension?.some((e) => e.url === CONVERTED_FROM_URL)) notes.push(HEIC_CONVERTED_NOTE);
  let date = instantOf(doc.date) ?? instantOf(attachment?.creation) ?? instantOf(doc.context?.period?.start);
  if (!date) {
    date = now().toISOString();
    if (!problem) notes.push(NO_FILE_DATE_NOTE);
  }
  const intent: FileIntent = {
    kind: "file",
    resourceType: "DocumentReference",
    externalId: id,
    patientExternalId,
    encounterExternalId: encounterRef(doc.context?.encounter?.[0]),
    file: { contentType, size, date },
    warnings: [],
  };
  if (data) intent.file.data = data;
  if (problem) intent.file.problem = problem;
  if (notes.length) intent.notes = notes;
  const own = ownIdOf(doc, ctx);
  if (own) intent.ownId = own;
  return intent;
}

export function documentReferenceFromFhir(
  doc: DocumentReference,
  ctx: ImportContext,
  now: () => Date = ctx.now,
): NoteIntent | FileIntent | SkipIntent {
  const checked = precheck(doc, doc.subject);
  if (typeof checked !== "string") return checked;
  const id = doc.id!;
  if (doc.status === "entered-in-error") return skip("DocumentReference", "entered_in_error", id);
  if (isTranscriptDocument(doc)) return skip("DocumentReference", "transcript", id);

  const contents = (doc.content ?? []).map((c) => c.attachment).filter(Boolean);
  const decoded = new Map<Attachment, Buffer>();
  const bytesOf = (a: Attachment): Buffer => {
    let b = decoded.get(a);
    if (!b) {
      b = Buffer.from(a.data ?? "", "base64");
      decoded.set(a, b);
    }
    return b;
  };
  const inline = contents.find((a) => {
    if (!clean(a.data)) return false;
    const type = clean(a.contentType)?.toLowerCase();
    // Without a declared type the bytes decide: a PDF or an image is a file, anything else text.
    if (type) return type.startsWith("text/");
    const bytes = bytesOf(a);
    return !sniffFileType(bytes) && !isHeic(bytes);
  });
  if (!inline) return fileIntent(doc, ctx, checked, contents, bytesOf, now);
  const text = decode(inline.data!);
  const body = clean(text?.replace(/\r\n?/g, "\n"));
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
