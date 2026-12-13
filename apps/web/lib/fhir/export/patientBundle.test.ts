import { describe, expect, test } from "bun:test";
import { buildPatientBundle, countBundle, patientResources, EXPORT_LEAVES_OUT_SENTENCE } from "./patientBundle";
import {
  DRAFT_NOTE_ID,
  DRAFT_NOTE_TEXT,
  FIXTURE_CTX,
  FIXTURE_NOW,
  TELEGRAM_VALUES,
  chartFixture,
} from "./__fixtures__/chart";
import type { FhirResource } from "../types";

const bundle = buildPatientBundle(chartFixture, FIXTURE_CTX);
const resources = bundle.entry!.map((e) => e.resource!) as FhirResource[];
const json = JSON.stringify(bundle);

/** Every attachment's text, decoded, so checks see note bodies too. */
const decodedText = resources
  .flatMap((r) => (r.resourceType === "DocumentReference" ? r.content : []))
  .map((c) => Buffer.from(c.attachment.data ?? "", "base64").toString("utf8"))
  .join("\n");

describe("patient Bundle of a chart with every kind of record", () => {
  test("snapshot", () => {
    expect(bundle).toMatchSnapshot();
  });

  test("collection Bundle, timestamp from the clock, fullUrls resolve", () => {
    expect(bundle.type).toBe("collection");
    expect(bundle.timestamp).toBe(FIXTURE_NOW.toISOString());
    for (const e of bundle.entry!) {
      expect(e.fullUrl).toBe(`https://emr.example.org/api/fhir/${e.resource!.resourceType}/${e.resource!.id}`);
    }
    const ids = new Set(bundle.entry!.map((e) => e.fullUrl));
    for (const r of resources) {
      const refs = JSON.stringify(r).match(/"reference":"([^"]+)"/g) ?? [];
      for (const ref of refs) {
        const target = ref.slice('"reference":"'.length, -1);
        expect(ids.has(`https://emr.example.org/api/fhir/${target}`)).toBe(true);
      }
    }
  });

  test("counts and order by type", () => {
    expect(countBundle(bundle)).toEqual({
      Patient: 1,
      Condition: 5, // diagnosis, chief complaint, 3 problems
      AllergyIntolerance: 3,
      MedicationRequest: 8, // 3 reported, 2 order lines, 3 prescription lines
      Procedure: 2,
      FamilyMemberHistory: 2,
      Observation: 2, // smoking, drinking ("None"); other drugs empty
      DocumentReference: 5, // draft left out
      CareTeam: 1,
    });
    const order = [...new Set(resources.map((r) => r.resourceType))];
    expect(order).toEqual([
      "Patient",
      "Condition",
      "AllergyIntolerance",
      "MedicationRequest",
      "Procedure",
      "FamilyMemberHistory",
      "Observation",
      "DocumentReference",
      "CareTeam",
    ]);
  });

  test("nothing Telegram-related in any output", () => {
    for (const value of TELEGRAM_VALUES) {
      expect(json).not.toContain(value);
      expect(decodedText).not.toContain(value);
    }
    expect(json.toLowerCase()).not.toContain("telegram");
    expect(decodedText.toLowerCase()).not.toContain("telegram");
  });

  test("drafts excluded", () => {
    expect(json).not.toContain(DRAFT_NOTE_ID);
    expect(decodedText).not.toContain(DRAFT_NOTE_TEXT);
    expect(resources.filter((r) => r.resourceType === "DocumentReference").length).toBe(
      chartFixture.notes.filter((n) => !n.draft).length,
    );
  });

  test("entered_in_error rows are exported with that status, not left out", () => {
    const wrong = chartFixture.listItems.filter((i) => i.status === "entered_in_error");
    expect(wrong.length).toBe(5);
    for (const item of wrong) {
      const r = resources.find((x) => x.id === item.id);
      expect(r).toBeDefined();
      const status =
        r!.resourceType === "Condition" || r!.resourceType === "AllergyIntolerance"
          ? r!.verificationStatus?.coding?.[0].code
          : (r as { status?: string }).status;
      expect(status).toBe("entered-in-error");
    }
  });

  test("call transcript is marked; NKA has both codings", () => {
    const transcript = resources.find(
      (r) => r.resourceType === "DocumentReference" && r.id === "77777777-0000-4000-8000-000000000005",
    );
    expect(transcript && "description" in transcript ? transcript.description : null).toBe(
      "Machine transcript of a video call. Not reviewed by a clinician.",
    );
    const nka = resources.find((r) => r.id === "22222222-0000-4000-8000-000000000002");
    expect(nka && nka.resourceType === "AllergyIntolerance" ? nka.code?.coding?.map((c) => c.code) : []).toEqual([
      "no-known-allergies",
      "716186003",
    ]);
  });

  test("list items of another patient are ignored; empty chart is just the Patient", () => {
    const other = { ...chartFixture.listItems[0], id: "11111111-0000-4000-8000-0000000000ff", patientId: "c82d2164-2bd6-423c-9efb-000e5f70eefe" };
    expect(patientResources({ ...chartFixture, listItems: [other] }, FIXTURE_CTX).some((r) => r.id === other.id)).toBe(false);
    const bare = buildPatientBundle(
      { patient: { id: chartFixture.patient.id }, listItems: [], notes: [], careTeam: [], medOrders: [], prescriptions: [] },
      FIXTURE_CTX,
    );
    expect(countBundle(bare)).toEqual({ Patient: 1 });
  });

  test("the dialog sentence names everything left out", () => {
    for (const w of ["photos", "media", "Telegram", "video calls", "staff chat", "draft notes"]) {
      expect(EXPORT_LEAVES_OUT_SENTENCE).toContain(w);
    }
  });
});
