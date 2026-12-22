import { describe, expect, test } from "bun:test";
import {
  EMPTY_NOTE_TEXT,
  TRANSCRIPT_NOTICE,
  formatNoteDate,
  noteFileName,
  noteTitle,
  renderNoteText,
  type NoteTextInput,
} from "./renderText";

const base = {
  id: "77777777-0000-4000-8000-000000000001",
  date: "2026-12-09T08:30:00.000Z",
  authorName: "Dr Omar Nasser",
  attendingPhysicianName: null,
} as const;

const note = (noteType: string, content: NoteTextInput["content"]): NoteTextInput => ({
  ...base,
  noteType,
  content,
});

describe("renderNoteText: every note type", () => {
  test("SOAP note with codes", () => {
    expect(
      renderNoteText(
        note("subjective", {
          subjective: "Pain 7/10.",
          objective: "Swelling.",
          assessment: "Fracture.",
          plan: "Nail.",
          icd10Codes: [{ code: "S82.201A", description: "Fracture of shaft of right tibia" }],
          cptCodes: [{ code: "27759", description: "Treatment of tibial shaft fracture" }],
        }),
      ),
    ).toBe(
      [
        "SOAP note",
        "Date: 2026-12-09 08:30 UTC",
        "Author: Dr Omar Nasser",
        "",
        "Subjective",
        "Pain 7/10.",
        "",
        "Objective",
        "Swelling.",
        "",
        "Assessment",
        "Fracture.",
        "",
        "Plan",
        "Nail.",
        "",
        "ICD-10 codes",
        "S82.201A Fracture of shaft of right tibia",
        "",
        "CPT codes",
        "27759 Treatment of tibial shaft fracture",
        "",
      ].join("\n"),
    );
  });

  test("procedure note; attending shown when not the author", () => {
    const text = renderNoteText({
      ...note("procedure", {
        attendingPhysician: "Dr Omar Nasser",
        procedureName: "Tendon transfer",
        diagnosis: "Tendon loss",
        notes: "Done.",
        plan: "Splint.",
      }),
      authorName: "Dr Youssef Amari",
      attendingPhysicianName: "Dr Omar Nasser",
    });
    expect(text).toContain("Procedure note\nDate: 2026-12-09 08:30 UTC\nAuthor: Dr Youssef Amari\nAttending physician: Dr Omar Nasser\n\n");
    for (const h of ["Procedure\nTendon transfer", "Attending physician\nDr Omar Nasser", "Diagnosis\nTendon loss", "Notes\nDone.", "Plan\nSplint."]) {
      expect(text).toContain(h);
    }
    expect(text).not.toContain("ICD-10 codes");
  });

  test("brief and triage notes", () => {
    expect(renderNoteText(note("blank", { noteField: "Cleared." }))).toBe(
      "Brief note\nDate: 2026-12-09 08:30 UTC\nAuthor: Dr Omar Nasser\n\nNote\nCleared.\n",
    );
    expect(renderNoteText(note("triage", { triageDetails: "Ortho review." }))).toContain(
      "Triage note\n",
    );
    expect(renderNoteText(note("triage", { triageDetails: "Ortho review." }))).toContain(
      "\n\nTriage details\nOrtho review.\n",
    );
  });

  test("call transcript: notice first, segments in time order, warnings", () => {
    const text = renderNoteText(
      note("patient_call", {
        videoCallSessionId: "x",
        callStartedAt: "2026-12-12T09:30:00.000Z",
        durationSeconds: 245,
        mode: "live",
        doctorLocale: "en-US",
        patientLocale: "ps-AF",
        languageSupported: false,
        engine: "whisper-small",
        droppedFrames: 3,
        segments: [
          { speaker: "patient", text: "Later", startMs: 65_000, endMs: 66_000 },
          { speaker: "doctor", text: "First", startMs: 1_000, endMs: 2_000 },
          { speaker: "doctor", text: "   ", startMs: 3_000, endMs: 4_000 },
        ],
        summary: "Doing well.",
      }),
    );
    const lines = text.split("\n");
    expect(lines.slice(0, 4)).toEqual([
      "Patient call transcript",
      "Date: 2026-12-09 08:30 UTC",
      "Author: Dr Omar Nasser",
      TRANSCRIPT_NOTICE,
    ]);
    expect(TRANSCRIPT_NOTICE).toBe("Machine transcript of a video call. Not reviewed by a clinician.");
    expect(text).toContain("Warning\nTranscribed in a language the speech engine does not support.");
    expect(text).toContain("Started: 2026-12-12 09:30 UTC\nLength: 4:05\nLanguages: clinician en-US, patient ps-AF\nTranscribed: during the call");
    expect(text).toContain("the transcript has gaps");
    expect(text).toContain("Clinician's summary\nDoing well.");
    expect(text).toContain("Transcript\n[0:01] Clinician: First\n[1:05] Patient: Later\n");
  });

  test("unknown note type falls back to its fields", () => {
    expect(renderNoteText(note("future_type", { body: "Hello" }))).toBe(
      "Note\nDate: 2026-12-09 08:30 UTC\nAuthor: Dr Omar Nasser\n\nbody\nHello\n",
    );
  });
});

describe("renderNoteText: empty, long, non-Latin", () => {
  test("empty content in every form", () => {
    const expected = `Brief note\nDate: 2026-12-09 08:30 UTC\nAuthor: Dr Omar Nasser\n\n${EMPTY_NOTE_TEXT}\n`;
    expect(renderNoteText(note("blank", null))).toBe(expected);
    expect(renderNoteText(note("blank", { noteField: "  \n " }))).toBe(expected);
    expect(renderNoteText(note("subjective", { subjective: "", objective: "", assessment: "", plan: "" }))).toContain(EMPTY_NOTE_TEXT);
    expect(renderNoteText(note("patient_call", { segments: [] } as never))).toContain(
      `${TRANSCRIPT_NOTICE}\n\n${EMPTY_NOTE_TEXT}`,
    );
    // No author, no date: header is just the title.
    expect(renderNoteText({ id: base.id, noteType: "triage", date: "not a date", content: null })).toBe(
      `Triage note\n\n${EMPTY_NOTE_TEXT}\n`,
    );
  });

  test("long content is kept whole, line breaks normalised", () => {
    const paragraph = "Wound reviewed, clean and dry. ".repeat(4000).trim();
    const text = renderNoteText(note("blank", { noteField: `${paragraph}\r\nSecond line\r\n` }));
    expect(text).toContain(paragraph);
    expect(text).toContain(`${paragraph}\nSecond line\n`);
    expect(text).not.toContain("\r");
    expect(text.length).toBeGreaterThan(120_000);
  });

  test("Arabic and Ukrainian come through unchanged", () => {
    const arabic = "المريض يشعر بتحسن. لا حمى.";
    const ukrainian = "Пацієнтка почувається краще. Температури немає.";
    const soap = renderNoteText(
      note("subjective", { subjective: arabic, objective: ukrainian, assessment: "", plan: "" }),
    );
    expect(soap).toContain(`Subjective\n${arabic}\n\nObjective\n${ukrainian}\n`);
    expect(Buffer.from(soap, "utf8").toString("utf8")).toBe(soap);
    const call = renderNoteText(
      note("patient_call", {
        segments: [{ speaker: "patient", text: "رجلي أفضل اليوم", startMs: 0, endMs: 1 }],
      } as never),
    );
    expect(call).toContain("[0:00] Patient: رجلي أفضل اليوم");
  });
});

describe("header for documents sent elsewhere", () => {
  test("patient line first, sent-on line after the author", () => {
    const text = renderNoteText(note("triage", { triageDetails: "x" }), {
      header: { patientName: "Layla Haddad", mrn: "000123", sentOn: "2026-12-13T09:00:00.000Z" },
    });
    expect(text.split("\n").slice(0, 5)).toEqual([
      "Patient: Layla Haddad, record number 000123",
      "Triage note",
      "Date: 2026-12-09 08:30 UTC",
      "Author: Dr Omar Nasser",
      "Sent from Firstline on 2026-12-13",
    ]);
    const call = renderNoteText(note("patient_call", null), {
      header: { patientName: "Layla Haddad", sentOn: "2026-12-13T09:00:00.000Z" },
    });
    expect(call.split("\n").slice(4, 6)).toEqual(["Sent from Firstline on 2026-12-13", TRANSCRIPT_NOTICE]);
  });
});

describe("helpers", () => {
  test("titles, file names, dates", () => {
    expect(noteTitle("subjective")).toBe("SOAP note");
    expect(noteTitle("nope")).toBe("Note");
    expect(noteFileName({ ...base, noteType: "patient_call" }, 2)).toBe(
      "Firstline transcript 2026-12-09 77777777 v2.txt",
    );
    expect(noteFileName({ ...base, noteType: "subjective" }, 1)).toBe(
      "Firstline soap 2026-12-09 77777777 v1.txt",
    );
    expect(() => noteFileName({ ...base, noteType: "blank" }, 0)).toThrow();
    expect(formatNoteDate(new Date("2026-01-02T03:04:59Z"))).toBe("2026-01-02 03:04 UTC");
    expect(formatNoteDate(null)).toBe("");
  });
});
