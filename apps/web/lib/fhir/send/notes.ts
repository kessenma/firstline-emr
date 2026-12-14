// lib/fhir/send/notes.ts
// Finished notes → text documents in the patient's OpenEMR chart (D6, O11; fhir-mapping.md →
// Notes). P3-G's SendNotes, called by the send step (execute.ts) once per patient.
//
// - The file name (`noteFileName`) is how a later send knows a note is already there: a note
//   whose file name is already listed in the category is never uploaded again. Names carry the
//   note type, date, the first 8 characters of the note id and a version; never a patient name.
// - external_identifiers (resource type DocumentReference): local id = note id, external id =
//   OpenEMR's document id, alt id = the file name, version = the version number sent ("1", "2"…),
//   last_synced_at = the note's `updated_at` as sent. A note whose `updated_at` is later than
//   that was edited since: it goes again as the next version (`… v2.txt`); the earlier document
//   stays, because OpenEMR's API can't replace or remove one.
// - No pending link: the upload answers no id, and the file name check makes a repeat safe (an
//   upload whose answer was lost is found by name on the next try and linked, not sent twice).
// - Category: the connection's (`medical_record` by default; the lower-case, underscore form, V13).
//   A category that doesn't exist still answers `true` but files the document nowhere, so the
//   first upload of a run is checked by listing it. If it isn't listed, or OpenEMR refuses the
//   file type, every remaining note of the run is "not sent" with one reason; no retry per note.
// - Visits (Phase 4, D6): a note whose visit was sent is uploaded with the visit's `eid`, so it
//   sits inside the visit in OpenEMR (V23). A note whose visit wasn't sent goes untied and says
//   so. Notes sent before visits existed stay untied: nothing is uploaded again just to tie one
//   (Q81), since OpenEMR can't move a document (O11).
// - Call transcripts: "transcript" in the file name and the unreviewed-machine-transcript notice
//   as the file's first line.
// - Never logs note text or file contents. Report reasons are content-free.

import { formatMrn } from "@firstline/shared/clinical";
import { RemoteError } from "../remote/types";
import type { SendItemReport } from "../jobs/types";
import type { NoteRowInput } from "../mappers/note";
import { isTranscript } from "../mappers/note";
import { noteFileName, renderNoteText, TRANSCRIPT_NOTICE } from "../notes/renderText";
import { parseTimestamp } from "../dates";
import { clean } from "../text";
import type { ExternalLink, SendNotes, SendNotesArgs } from "./types";
import { SEND_RESOURCE_TYPE } from "./types";

export const NOTE_MIME_TYPE = "text/plain";

export const NOTE_REASONS = {
  newVersion: (n: number) =>
    `Edited since it was last sent: sent as version ${n}; the earlier version stays in OpenEMR`,
  alreadyThere: "Already in OpenEMR (a document with this note's file name is there); linked, not sent again",
  fromOpenEmr: "Came from OpenEMR; not sent back",
  categoryMissing: (category: string) =>
    `Not sent: OpenEMR accepted the file but didn't file it under the document category "${category}", ` +
    "so that category doesn't exist there. Pick an existing category in the OpenEMR connection settings",
  refused: (message: string) => `Not sent: ${message}. Check OpenEMR's document upload settings`,
  notListed: "OpenEMR accepted the file but doesn't list it; check the patient's Documents in OpenEMR",
  visitNotSent: "Sent without its visit: the visit wasn't sent to OpenEMR",
} as const;

/** The category as OpenEMR's `path` takes it: lower case, spaces as underscores (V13). */
export function documentCategoryPath(category: string | null | undefined): string {
  const c = clean(category) ?? "medical_record";
  return c
    .split("/")
    .map((part) => part.trim().toLowerCase().replace(/\s+/g, "_"))
    .filter(Boolean)
    .join("/") || "medical_record";
}

/** `Firstline <type> <date> <id8> v<n>.txt` → n, for any date (the note's date may have changed). */
function listedVersions(noteId: string, names: Iterable<string>): number[] {
  const id8 = noteId.replace(/-/g, "").slice(0, 8);
  const re = new RegExp(`^Firstline \\S+ \\S+ ${id8} v(\\d+)\\.txt$`);
  const out: number[] = [];
  for (const name of names) {
    const m = re.exec(name);
    if (m) out.push(Number(m[1]));
  }
  return out;
}

/** The file's text: the Phase 2 rendering with the header, the transcript notice moved first. */
export function noteDocumentText(
  note: NoteRowInput,
  patient: SendNotesArgs["patient"],
  sentOn: Date,
): string {
  const name = [clean(patient.firstName), clean(patient.lastName)].filter(Boolean).join(" ");
  const mrn = typeof patient.mrn === "number" ? formatMrn(patient.mrn) : clean(patient.mrn ?? null);
  const text = renderNoteText(note, { header: { patientName: name || null, mrn: mrn ?? null, sentOn } });
  if (!isTranscript(note)) return text;
  // The first line says it's an unreviewed machine transcript (README → Edge cases, D6).
  const rest = text.replace(`\n${TRANSCRIPT_NOTICE}`, "");
  return `${TRANSCRIPT_NOTICE}\n${rest}`;
}

interface NotePlan {
  note: NoteRowInput;
  link: ExternalLink | null;
  version: number;
  fileName: string;
  updatedAt: Date | null;
}

export const sendNotes: SendNotes = async (args) => {
  const { api, links, notes } = args;
  const category = documentCategoryPath(args.category);
  const reports = new Map<string, SendItemReport>();
  const report = (r: Omit<SendItemReport, "kind">) => reports.set(r.localId, { kind: "note", ...r });
  const finished = notes.filter((n) => !n.draft);
  if (!finished.length) return [];

  const known = (await links.load(finished.map((n) => n.id))).filter(
    (l) => l.resourceType === SEND_RESOURCE_TYPE.note,
  );

  // Decide per note from the links alone; list the category only when something may go.
  const work: NotePlan[] = [];
  for (const note of finished) {
    const link = known.find((l) => l.localId === note.id) ?? null;
    const updatedAt = parseTimestamp(note.updatedAt ?? null);
    if (link && !link.owned) {
      report({ localId: note.id, outcome: "unchanged", reason: NOTE_REASONS.fromOpenEmr });
      continue;
    }
    const sentVersion = link ? Number(link.version) || 1 : 0;
    const edited = !link || !link.lastSyncedAt || !updatedAt || updatedAt.getTime() > link.lastSyncedAt.getTime();
    if (link && !edited) {
      report({ localId: note.id, outcome: "unchanged" });
      continue;
    }
    const version = link ? sentVersion + 1 : 1;
    work.push({ note, link, version, fileName: noteFileName(note, version), updatedAt });
  }
  if (!work.length) return finished.map((n) => reports.get(n.id)!);

  let listed = await api.listDocuments(args.pid, category);
  const names = () => new Set(listed.map((d) => d.filename));
  const now = args.now();

  async function link(p: NotePlan, documentId: string | null, fileName: string, version: number) {
    await links.save(SEND_RESOURCE_TYPE.note, p.note.id, {
      externalId: documentId ?? fileName,
      altId: fileName,
      version: String(version),
      syncedAt: p.updatedAt ?? now,
    });
  }

  const uploads: NotePlan[] = [];
  for (const p of work) {
    const there = names();
    if (!p.link) {
      // No link but versions listed (an answer lost, or links lost with a restored backup):
      // adopt the newest instead of sending version 1 again.
      const versions = listedVersions(p.note.id, there);
      if (versions.length) {
        const v = Math.max(...versions);
        const doc = listed.find((d) => listedVersions(p.note.id, [d.filename])[0] === v)!;
        await link(p, doc.id, doc.filename, v);
        report({ localId: p.note.id, outcome: "unchanged", reason: NOTE_REASONS.alreadyThere });
        continue;
      }
    } else if (there.has(p.fileName)) {
      // This version went before, but its answer (or the link update) was lost.
      const doc = listed.find((d) => d.filename === p.fileName)!;
      await link(p, doc.id, p.fileName, p.version);
      report({ localId: p.note.id, outcome: "unchanged", reason: NOTE_REASONS.alreadyThere });
      continue;
    }
    uploads.push(p);
  }

  // A listed document proves the category exists; otherwise the first upload has to.
  let categoryExists = listed.length > 0;
  let stopReason: string | null = null;
  for (const p of uploads) {
    if (stopReason) {
      report({ localId: p.note.id, outcome: "not_sent", reason: stopReason });
      continue;
    }
    const body = new TextEncoder().encode(noteDocumentText(p.note, args.patient, now));
    const visit = args.noteVisits?.[p.note.id];
    try {
      await api.uploadDocument(args.pid, category, p.fileName, body, NOTE_MIME_TYPE, visit ? { eid: visit } : undefined);
    } catch (err) {
      // Refused (type not allowed, can't be stored): the same for every note of this run.
      if (err instanceof RemoteError && (err.kind === "validation" || err.kind === "version")) {
        stopReason = NOTE_REASONS.refused(err.message);
        report({ localId: p.note.id, outcome: "not_sent", reason: stopReason });
        continue;
      }
      // Auth, connection, transient: the caller stops or retries; a repeat finds by name what
      // already went (each upload is linked before the next starts).
      throw err;
    }
    // The upload answers no id, and a missing category still answers `true` (V13): the listing
    // gives the id and shows the file was filed.
    listed = await api.listDocuments(args.pid, category);
    const doc = listed.find((d) => d.filename === p.fileName);
    if (!doc) {
      if (!categoryExists) {
        stopReason = NOTE_REASONS.categoryMissing(category);
        report({ localId: p.note.id, outcome: "not_sent", reason: stopReason });
      } else {
        report({ localId: p.note.id, outcome: "failed", reason: NOTE_REASONS.notListed });
      }
      continue;
    }
    categoryExists = true;
    await link(p, doc.id, p.fileName, p.version);
    const untied = visit === null ? ` ${NOTE_REASONS.visitNotSent}` : "";
    report(
      p.version > 1
        ? { localId: p.note.id, outcome: "updated", reason: `${NOTE_REASONS.newVersion(p.version)}${untied ? `.${untied}` : ""}` }
        : untied
          ? { localId: p.note.id, outcome: "created", reason: NOTE_REASONS.visitNotSent }
          : { localId: p.note.id, outcome: "created" },
    );
  }

  return finished.map((n) => reports.get(n.id)!).filter(Boolean);
};
