// lib/fhir/notes/renderText.ts
//
// One note → plain text with headings, for every note type. The FHIR export puts this text in
// DocumentReference.content[0].attachment, and Phase 3 uploads exactly this text to OpenEMR as
// a document (fhir-mapping.md → Notes; D6). Pure: no clock, no time zone, no database.
//
// Changing the wording changes every document sent after the change (an edited note is sent as
// a new version anyway), but never change `noteFileName`: a later send finds earlier uploads by
// that name.

import {
  UNSUPPORTED_LANGUAGE_DISCLAIMER,
  formatSegmentTime,
  type NoteContent,
  type NoteType,
  type PatientCallNoteContent,
  type ProcedureNoteContent,
  type SubjectiveNoteContent,
} from "@firstline/shared/patient";
import type { Timestamp } from "../types";
import { parseTimestamp, toFhirDate } from "../dates";
import { clean } from "../text";

/** The note fields the renderer reads. A `notes` row and the shared `NoteBase` both fit. */
export interface NoteTextInput {
  id: string;
  noteType: NoteType | string;
  date: Timestamp;
  authorName?: string | null;
  attendingPhysicianName?: string | null;
  content?: NoteContent | Record<string, unknown> | null;
}

export interface RenderNoteOptions {
  /**
   * Lines a document sent to another system starts with (Phase 3): the patient's name and record
   * number, and the day it was sent. Left out of the FHIR file export, where the
   * DocumentReference already points at the patient.
   */
  header?: {
    patientName?: string | null;
    /** Record number as shown (`000123`). */
    mrn?: string | null;
    sentOn?: Timestamp | null;
  };
}

/** First line after the header of every call transcript (D6). */
export const TRANSCRIPT_NOTICE =
  "Machine transcript of a video call. Not reviewed by a clinician.";

/** Shown when a note has nothing to render. */
export const EMPTY_NOTE_TEXT = "(No content)";

const TITLES: Record<NoteType, string> = {
  procedure: "Procedure note",
  subjective: "SOAP note",
  blank: "Brief note",
  triage: "Triage note",
  patient_call: "Patient call transcript",
};

/** The note's title, e.g. "SOAP note". Unknown types read "Note". */
export function noteTitle(noteType: string): string {
  return TITLES[noteType as NoteType] ?? "Note";
}

/** Note type as it appears in a sent file's name; transcripts are `transcript` (D6). */
const FILE_TYPES: Record<NoteType, string> = {
  procedure: "procedure",
  subjective: "soap",
  blank: "note",
  triage: "triage",
  patient_call: "transcript",
};

/**
 * `Firstline <note type> <date> <first 8 of the note id> v<n>.txt` (fhir-mapping.md → Notes).
 * Never change this pattern once notes have been sent.
 */
export function noteFileName(
  note: Pick<NoteTextInput, "id" | "noteType" | "date">,
  version: number,
): string {
  if (!Number.isInteger(version) || version < 1) throw new Error("noteFileName: version >= 1");
  const type = FILE_TYPES[note.noteType as NoteType] ?? "note";
  const date = toFhirDate(note.date) ?? "undated";
  return `Firstline ${type} ${date} ${note.id.replace(/-/g, "").slice(0, 8)} v${version}.txt`;
}

/** `2026-12-09 08:30 UTC`, or "" when the value isn't a date. */
export function formatNoteDate(value: Timestamp | null | undefined): string {
  const d = parseTimestamp(value);
  if (!d) return "";
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
}

function body(text: unknown): string | undefined {
  if (typeof text !== "string") return undefined;
  const normalized = text.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "");
  return clean(normalized);
}

type Section = { heading: string; text: string };

function section(heading: string, text: unknown): Section | null {
  const t = body(text);
  return t ? { heading, text: t } : null;
}

function codeLines(codes: unknown): string | undefined {
  if (!Array.isArray(codes)) return undefined;
  const lines = codes
    .map((c) => {
      if (!c || typeof c !== "object") return "";
      const { code, description } = c as { code?: unknown; description?: unknown };
      return [body(code), body(description)].filter(Boolean).join(" ");
    })
    .filter(Boolean);
  return lines.length ? lines.join("\n") : undefined;
}

function procedureSections(c: Partial<ProcedureNoteContent>): Array<Section | null> {
  return [
    section("Procedure", c.procedureName),
    section("Attending physician", c.attendingPhysician),
    section("Diagnosis", c.diagnosis),
    section("ICD-10 codes", codeLines(c.icd10Codes)),
    section("CPT codes", codeLines(c.cptCodes)),
    section("Notes", c.notes),
    section("Plan", c.plan),
  ];
}

function soapSections(c: Partial<SubjectiveNoteContent>): Array<Section | null> {
  return [
    section("Subjective", c.subjective),
    section("Objective", c.objective),
    section("Assessment", c.assessment),
    section("Plan", c.plan),
    section("ICD-10 codes", codeLines(c.icd10Codes)),
    section("CPT codes", codeLines(c.cptCodes)),
  ];
}

function duration(seconds: unknown): string | undefined {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return undefined;
  return formatSegmentTime(seconds * 1000);
}

function transcriptSections(c: Partial<PatientCallNoteContent>): Array<Section | null> {
  const call: string[] = [];
  const started = formatNoteDate(typeof c.callStartedAt === "string" ? c.callStartedAt : null);
  if (started) call.push(`Started: ${started}`);
  const length = duration(c.durationSeconds);
  if (length) call.push(`Length: ${length}`);
  const doctor = body(c.doctorLocale);
  const patient = body(c.patientLocale);
  if (doctor || patient) {
    call.push(`Languages: clinician ${doctor ?? "unknown"}, patient ${patient ?? "unknown"}`);
  }
  if (c.mode === "live" || c.mode === "post_call") {
    call.push(`Transcribed: ${c.mode === "live" ? "during the call" : "after the call"}`);
  }
  const engine = body(c.engine);
  if (engine) call.push(`Speech engine: ${engine}`);
  if (typeof c.droppedFrames === "number" && c.droppedFrames > 0) {
    call.push(`Audio was lost during recording (${c.droppedFrames} frames): the transcript has gaps.`);
  }

  const segments = (Array.isArray(c.segments) ? c.segments : [])
    .filter((s) => s && typeof s === "object" && body(s.text))
    .slice()
    .sort((a, b) => (Number(a.startMs) || 0) - (Number(b.startMs) || 0))
    .map((s) => {
      const who = s.speaker === "doctor" ? "Clinician" : s.speaker === "patient" ? "Patient" : "Speaker";
      return `[${formatSegmentTime(Number(s.startMs) || 0)}] ${who}: ${body(s.text)}`;
    });

  return [
    c.languageSupported === false ? section("Warning", UNSUPPORTED_LANGUAGE_DISCLAIMER) : null,
    section("Call", call.join("\n")),
    section("Clinician's summary", c.summary),
    section("Transcript", segments.join("\n")),
  ];
}

function genericSections(c: Record<string, unknown>): Array<Section | null> {
  return Object.entries(c).map(([key, value]) => section(key, value));
}

function sectionsFor(note: NoteTextInput): Section[] {
  const c = (note.content ?? null) as Record<string, unknown> | null;
  if (!c || typeof c !== "object") return [];
  let list: Array<Section | null>;
  switch (note.noteType) {
    case "procedure":
      list = procedureSections(c as Partial<ProcedureNoteContent>);
      break;
    case "subjective":
      list = soapSections(c as Partial<SubjectiveNoteContent>);
      break;
    case "blank":
      list = [section("Note", c.noteField)];
      break;
    case "triage":
      list = [section("Triage details", c.triageDetails)];
      break;
    case "patient_call":
      list = transcriptSections(c as Partial<PatientCallNoteContent>);
      break;
    default:
      list = genericSections(c);
  }
  return list.filter((s): s is Section => s !== null);
}

/** The note's filled parts as heading + text, in print order (no header lines). */
export function noteSections(note: NoteTextInput): Array<{ heading: string; text: string }> {
  return sectionsFor(note);
}

/**
 * The note as plain text: a header (title, date, author), the transcript notice for call
 * transcripts, then one heading per filled part. Line breaks are `\n`; the text ends with one.
 */
export function renderNoteText(note: NoteTextInput, options: RenderNoteOptions = {}): string {
  const head: string[] = [];
  const h = options.header;
  if (h) {
    const name = clean(h.patientName);
    const mrn = clean(h.mrn);
    if (name || mrn) {
      head.push(
        `Patient: ${[name, mrn ? `record number ${mrn}` : undefined].filter(Boolean).join(", ")}`,
      );
    }
  }
  head.push(noteTitle(note.noteType));
  const date = formatNoteDate(note.date);
  if (date) head.push(`Date: ${date}`);
  const author = clean(note.authorName);
  if (author) head.push(`Author: ${author}`);
  const attending = clean(note.attendingPhysicianName);
  if (attending && attending !== author) head.push(`Attending physician: ${attending}`);
  const sentOn = h?.sentOn ? toFhirDate(h.sentOn) : undefined;
  if (sentOn) head.push(`Sent from Firstline on ${sentOn}`);
  if (note.noteType === "patient_call") head.push(TRANSCRIPT_NOTICE);

  const sections = sectionsFor(note);
  const parts = [head.join("\n")];
  if (sections.length === 0) parts.push(EMPTY_NOTE_TEXT);
  else for (const s of sections) parts.push(`${s.heading}\n${s.text}`);
  return parts.join("\n\n") + "\n";
}
