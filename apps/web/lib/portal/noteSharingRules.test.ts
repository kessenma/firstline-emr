// apps/web/lib/portal/noteSharingRules.test.ts
// The pure rules of sharing notes with portal patients (Phase 14).
import { describe, expect, test } from "bun:test";
import {
  authorNotice,
  chartAccessNoteReason,
  chartShareRefusal,
  currentShare,
  editedSinceShared,
  isShareableNoteType,
  portalNoteSections,
  shareRefusal,
  stableJson,
  type ShareEntry,
} from "./noteSharingRules";

const entry = (id: string, editType: "shared" | "unshared", at: string, snapshot: unknown = null): ShareEntry => ({
  id,
  editType,
  editorId: null,
  editorName: null,
  createdAt: new Date(at),
  contentSnapshot: snapshot,
});

describe("who may share", () => {
  const ok = { sharingOn: true, channel: "portal" as const, draft: false, noteType: "subjective" };

  test("a published SOAP note of a portal patient, with the switch on", () => {
    expect(shareRefusal(ok)).toBeNull();
    expect(chartShareRefusal(ok)).toBeNull();
  });

  test("the switch off comes first, then the channel, then the note", () => {
    expect(shareRefusal({ ...ok, sharingOn: false, channel: "telegram", draft: true })).toBe("sharing_off");
    expect(shareRefusal({ ...ok, channel: "telegram", draft: true })).toBe("not_portal");
    expect(shareRefusal({ ...ok, channel: "none" })).toBe("not_portal");
    expect(shareRefusal({ ...ok, draft: true, noteType: "patient_call" })).toBe("draft");
    expect(shareRefusal({ ...ok, noteType: "patient_call" })).toBe("not_shareable");
    expect(shareRefusal({ ...ok, noteType: "something_new" })).toBe("not_shareable");
  });

  test("shareable kinds", () => {
    for (const t of ["subjective", "procedure", "blank", "triage"]) expect(isShareableNoteType(t)).toBe(true);
    for (const t of ["patient_call", "", null, 3]) expect(isShareableNoteType(t)).toBe(false);
  });
});

describe("share state", () => {
  test("no entries: not shared", () => {
    expect(currentShare([])).toBeNull();
  });

  test("the newest entry decides, whatever the order given", () => {
    const s1 = entry("s1", "shared", "2026-12-01T10:00:00Z");
    const u1 = entry("u1", "unshared", "2026-12-02T10:00:00Z");
    const s2 = entry("s2", "shared", "2026-12-03T10:00:00Z");
    expect(currentShare([s1])?.id).toBe("s1");
    expect(currentShare([u1, s1])).toBeNull();
    expect(currentShare([s1, u1])).toBeNull();
    expect(currentShare([s2, u1, s1])?.id).toBe("s2");
    expect(currentShare([s1, s2, u1])?.id).toBe("s2");
  });

  test("equal times: the first given wins (readers pass newest first)", () => {
    const a = entry("a", "unshared", "2026-12-01T10:00:00Z");
    const b = entry("b", "shared", "2026-12-01T10:00:00Z");
    expect(currentShare([a, b])).toBeNull();
    expect(currentShare([b, a])?.id).toBe("b");
  });
});

describe("edited since shared", () => {
  test("key order and missing fields don't count as an edit", () => {
    expect(stableJson({ b: 1, a: [1, { y: 2, x: undefined }] })).toBe('{"a":[1,{"y":2}],"b":1}');
    expect(editedSinceShared({ plan: "p", subjective: "s" }, { subjective: "s", plan: "p" })).toBe(false);
  });

  test("a changed word does", () => {
    expect(editedSinceShared({ plan: "p2" }, { plan: "p" })).toBe(true);
    expect(editedSinceShared(null, { plan: "p" })).toBe(true);
  });
});

describe("what the patient sees", () => {
  test("SOAP: the four parts in order, codes, empty parts and unknown fields left out", () => {
    expect(
      portalNoteSections("subjective", {
        subjective: " Pain in the knee ",
        objective: "",
        assessment: "Sprain",
        plan: "Rest",
        icd10Codes: [{ code: "S83.4", description: "Sprain" }, { code: "", description: "" }],
        cptCodes: [],
        secret: "hidden",
      }),
    ).toEqual([
      { heading: "noteSubjective", text: "Pain in the knee" },
      { heading: "noteAssessment", text: "Sprain" },
      { heading: "notePlan", text: "Rest" },
      { heading: "noteDiagnosisCodes", codes: [{ code: "S83.4", description: "Sprain" }] },
    ]);
  });

  test("procedure, brief and triage notes", () => {
    expect(portalNoteSections("procedure", { procedureName: "Cast", diagnosis: "Fracture", notes: "", plan: "Review" })).toEqual([
      { heading: "noteProcedure", text: "Cast" },
      { heading: "noteDiagnosis", text: "Fracture" },
      { heading: "notePlan", text: "Review" },
    ]);
    expect(portalNoteSections("blank", { noteField: "Brief text" })).toEqual([{ heading: null, text: "Brief text" }]);
    expect(portalNoteSections("triage", { triageDetails: "Seen" })).toEqual([{ heading: "noteDetails", text: "Seen" }]);
  });

  test("broken content gives nothing rather than failing", () => {
    expect(portalNoteSections("subjective", null)).toEqual([]);
    expect(portalNoteSections("blank", "text")).toEqual([]);
    expect(portalNoteSections("procedure", { procedureName: 3, cptCodes: "x" })).toEqual([]);
  });
});

describe("the author's notice and the record", () => {
  test("names the note and the sharer, never the text", () => {
    const n = authorNotice({ sharerName: "Dr. Sam Sharer", noteType: "subjective", noteDate: new Date("2026-12-10T23:30:00Z") });
    expect(n.title).toBe("Your note was shared with a patient");
    expect(n.message).toBe("Dr. Sam Sharer shared your SOAP note of 2026-12-10 with the patient in the portal.");
    expect(authorNotice({ sharerName: " ", noteType: "x", noteDate: new Date("bad") }).message).toBe(
      "A colleague shared your note of unknown date with the patient in the portal.",
    );
  });

  test("the record's line names the note and the version", () => {
    expect(
      chartAccessNoteReason({ noteType: "procedure", noteDate: new Date("2026-12-01T09:00:00Z"), noteId: "n-1", versionId: "v-1" }),
    ).toBe("Procedure note of 2026-12-01 · note n-1 · version v-1");
  });
});
