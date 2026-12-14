import { describe, expect, test } from "bun:test";
import type { Bundle, Condition, DocumentReference, Encounter, FhirResource, Observation } from "fhir/r4";
import type { ImportContext } from "../jobs/types";
import { patientResources } from "../export/patientBundle";
import { chartFixture, FIXTURE_CTX, VISIT_ID, VIDEO_VISIT_ID, REMOVED_VISIT_ID } from "../export/__fixtures__/chart";
import { buildCollectionBundle } from "../bundle";
import { noteFileName } from "../notes/renderText";
import { linkKey } from "./ids";
import { mapResource } from "./mapResource";
import {
  emptyFacts,
  isRecordWrite,
  planImport,
  type PlanFacts,
  type PlannedWrite,
} from "./plan";
import { fixtureNdjson } from "./testSupport";
import { VISIT_NOT_IN_FILE_NOTE } from "./mappers/shared";

const OTHER: ImportContext = {
  serverUrl: "https://other-firstline.example.org",
  now: () => new Date("2026-12-13T12:00:00Z"),
  sourceSystem: "https://emr.example.org",
};
const SAME: ImportContext = { ...OTHER, serverUrl: FIXTURE_CTX.serverUrl };
const JOB = "11111111-2222-4333-8444-555555555555";
const JOB2 = "99999999-2222-4333-8444-555555555555";
const opts = (jobId = JOB) => ({ jobId, sourceSystem: OTHER.sourceSystem, mode: "apply" as const });

const fixture86 = () =>
  fixtureNdjson("openemr-8.6.0")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as FhirResource);

/** A Firstline chart export (the made-up chart with visits, vitals, labs, notes). */
const exported = () => patientResources(chartFixture, FIXTURE_CTX);

function factsAfter(writes: PlannedWrite[], jobId: string): PlanFacts {
  const facts = emptyFacts();
  for (const w of writes) {
    const type = w.op === "create_patient" || w.op === "link_patient" ? "Patient" : isRecordWrite(w) ? w.resourceType : null;
    if (!type || !("externalId" in w)) continue;
    facts.links.set(linkKey(type, w.externalId), {
      localId: w.localId,
      createdByJobId: jobId,
      localExists: true,
      editedHere: false,
    });
    if (w.op === "create_encounter")
      facts.encounterRows.set(w.localId, { patientId: w.patientId, startAt: w.encounter.startAt });
  }
  return facts;
}

const count = (writes: PlannedWrite[], op: PlannedWrite["op"]) => writes.filter((w) => w.op === op).length;

describe("incoming visits, vitals and notes (OpenEMR 8.6.0)", () => {
  test("Encounter → visit: class, reason, date, type in the note", () => {
    const enc = fixture86().find((r) => r.resourceType === "Encounter") as Encounter;
    const mapped = mapResource(enc, OTHER);
    expect(mapped).toMatchObject({
      kind: "encounter",
      externalId: enc.id,
      encounter: {
        class: "AMB",
        status: "finished",
        startAt: new Date(enc.period!.start!).toISOString(),
        endAt: null,
        reasonText: enc.reasonCode![0].text,
        note: "Type: Encounter for check up (procedure)",
      },
    });
  });

  test("Observation: measured values kept with UCUM units; no-value, panel and BMI skipped", () => {
    const obs = fixture86().filter((r) => r.resourceType === "Observation") as Observation[];
    const code = (o: Observation) => o.code.coding![0].code;
    const weight = mapResource(obs.find((o) => code(o) === "29463-7")!, OTHER);
    expect(weight).toMatchObject({
      kind: "observation",
      observation: { category: "vital_signs", code: "29463-7", text: "Weight", unit: "[lb_av]", valueNum: expect.any(Number) },
    });
    expect((weight as { encounterExternalId: string }).encounterExternalId).toBeTruthy();
    const bp = mapResource(obs.find((o) => code(o) === "85354-9")!, OTHER);
    expect(bp).toMatchObject({
      observation: {
        text: "Blood pressure",
        valueNum: null,
        components: [
          { code: "8480-6", unit: "mm[Hg]" },
          { code: "8462-4", unit: "mm[Hg]" },
        ],
      },
    });
    expect(mapResource(obs.find((o) => code(o) === "85353-1")!, OTHER)).toMatchObject({ kind: "skip", reason: "panel" });
    expect(mapResource(obs.find((o) => code(o) === "39156-5")!, OTHER)).toMatchObject({ kind: "skip", reason: "computed" });
    expect(mapResource(obs.find((o) => code(o) === "96607-7")!, OTHER)).toMatchObject({ kind: "skip", reason: "computed" });
    expect(mapResource(obs.find((o) => code(o) === "9279-1")!, OTHER)).toMatchObject({ kind: "skip", reason: "no_value" });
  });

  test("the fixture gives 2 visits and 10 vitals, all inside their visit; a re-import adds nothing", () => {
    const first = planImport(fixture86(), emptyFacts(), OTHER, opts());
    expect(count(first.writes, "create_encounter")).toBe(2);
    expect(count(first.writes, "create_observation")).toBe(10);
    const visits = new Set(first.writes.filter((w) => w.op === "create_encounter").map((w) => w.localId));
    const obs = first.writes.filter((w) => w.op === "create_observation");
    expect(obs.every((w) => w.op === "create_observation" && w.encounterId && visits.has(w.encounterId))).toBe(true);
    const second = planImport(fixture86(), factsAfter(first.writes, JOB), OTHER, opts(JOB2));
    expect(second.writes).toEqual([]);
    expect(second.report.byType.Encounter.matched).toBe(2);
    expect(second.report.byType.Observation.matched).toBe(10);
  });
});

describe("documents (Q79)", () => {
  const base: DocumentReference = {
    resourceType: "DocumentReference",
    id: "doc-1",
    status: "current",
    subject: { reference: "Patient/p-1" },
    content: [],
  };
  const inline = (text: string, extra: Partial<DocumentReference> = {}): DocumentReference => ({
    ...base,
    type: { coding: [{ system: "http://loinc.org", code: "11506-3", display: "Progress note" }] },
    date: "2026-11-20T10:00:00+00:00",
    author: [{ display: "Dr. Made Up" }],
    context: { encounter: [{ reference: "Encounter/enc-1" }] },
    content: [{ attachment: { contentType: "text/plain", data: Buffer.from(text).toString("base64") } }],
    ...extra,
  });

  test("an OpenEMR clinical note with inline text → a note with title, date, author and visit", () => {
    expect(mapResource(inline("Doing well (made-up)."), OTHER)).toMatchObject({
      kind: "note",
      encounterExternalId: "enc-1",
      authorDisplay: "Dr. Made Up",
      note: { date: "2026-11-20T10:00:00.000Z", text: "Progress note\n\nDoing well (made-up)." },
    });
  });

  test("only a link to a text file, a transcript, a note Firstline sent: not imported", () => {
    const linkOnly = { ...base, content: [{ attachment: { contentType: "text/plain", url: "/fhir/Binary/x" } }] };
    expect(mapResource(linkOnly, OTHER)).toMatchObject({ kind: "skip", reason: "text_not_in_file" });
    const pdf = { ...base, content: [{ attachment: { contentType: "application/pdf", data: "JVBERi0=" } }] };
    expect(mapResource(pdf, OTHER)).toMatchObject({ kind: "file", file: { contentType: "application/pdf", size: 5 } });
    const transcript = exported().find(
      (r) => r.resourceType === "DocumentReference" && r.description?.startsWith("Machine transcript"),
    )!;
    expect(mapResource(transcript, OTHER)).toMatchObject({ kind: "skip", reason: "transcript" });
    const sent = {
      ...base,
      content: [
        {
          attachment: {
            contentType: "text/plain",
            url: "/fhir/Binary/y",
            title: noteFileName({ id: "a1b2c3d4-0000-4000-8000-000000000000", noteType: "subjective", date: "2026-11-02" }, 1),
          },
        },
      ],
    };
    expect(mapResource(sent, OTHER)).toMatchObject({ kind: "skip", reason: "sent_from_firstline" });
  });

  test("a note or vital naming a visit that isn't in the file is kept without one, with a note", () => {
    const bundle = [
      { resourceType: "Patient", id: "p-1", name: [{ family: "Testperson", given: ["Zz"] }] },
      inline("Seen today (made-up)."),
    ] as FhirResource[];
    const { writes, report } = planImport(bundle, emptyFacts(), OTHER, opts());
    const note = writes.find((w) => w.op === "create_note");
    expect(note).toMatchObject({ encounterId: null });
    expect(report.notes?.some((n) => n.startsWith(VISIT_NOT_IN_FILE_NOTE))).toBe(true);
  });
});

test("a visit diagnosis keeps its visit's date in the note", () => {
  const bundle = [
    { resourceType: "Patient", id: "p-1", name: [{ family: "Testperson", given: ["Zz"] }] },
    {
      resourceType: "Encounter",
      id: "enc-1",
      status: "finished",
      class: { code: "AMB" },
      subject: { reference: "Patient/p-1" },
      period: { start: "2026-11-20T09:00:00Z" },
    },
    {
      resourceType: "Condition",
      id: "c-1",
      subject: { reference: "Patient/p-1" },
      encounter: { reference: "Encounter/enc-1" },
      category: [{ coding: [{ code: "encounter-diagnosis" }] }],
      code: { text: "Sprained ankle (made-up)" },
    } satisfies Condition,
  ] as FhirResource[];
  const { writes } = planImport(bundle, emptyFacts(), OTHER, opts());
  const item = writes.find((w) => w.op === "create_item");
  expect(item && item.op === "create_item" ? item.item.note : null).toBe(
    "Visit: 2026-11-20\n\nCategory: encounter-diagnosis",
  );
});

describe("Firstline export → import round trip", () => {
  test("into another server: visits, vitals, labs, notes in their visit; BMI not imported", () => {
    const { writes, report } = planImport(exported(), emptyFacts(), OTHER, opts());
    expect(count(writes, "create_encounter")).toBe(3 - 1); // the removed visit is skipped
    expect(report.byType.Encounter.skipped).toEqual([expect.objectContaining({ code: "entered_in_error", count: 1 })]);
    // 4 vitals + 2 labs; the visit's BMI is skipped (computed here), social history not taken.
    expect(count(writes, "create_observation")).toBe(6);
    expect(report.byType.Observation.skipped).toEqual([expect.objectContaining({ code: "computed", count: 1 })]);
    expect(report.notTaken?.Observation).toBe(2);
    const visitIds = new Map(
      writes.filter((w) => w.op === "create_encounter").map((w) => [w.externalId, w.localId]),
    );
    expect([...visitIds.keys()].sort()).toEqual([VISIT_ID, VIDEO_VISIT_ID].sort());
    expect(visitIds.has(REMOVED_VISIT_ID)).toBe(false);
    for (const w of writes) {
      if (w.op === "create_observation") expect(w.encounterId).toBe(visitIds.get(VISIT_ID)!);
    }
    const soap = writes.find((w) => w.op === "create_note" && w.externalId === "77777777-0000-4000-8000-000000000001");
    expect(soap).toMatchObject({ encounterId: visitIds.get(VISIT_ID) });
    const bp = writes.find((w) => w.op === "create_observation" && w.observation.code === "85354-9");
    expect(bp && bp.op === "create_observation" ? bp.observation.components : null).toEqual([
      { code: "8480-6", value: 124, unit: "mm[Hg]" },
      { code: "8462-4", value: 82, unit: "mm[Hg]" },
    ]);
    // Prescription lines from another server become medicines (Q78).
    const medicines = writes.filter((w) => w.op === "create_item" && w.item.kind === "medication");
    expect(medicines.length).toBeGreaterThanOrEqual(3);

    // Exported twice: the same ids, so a second import matches everything and adds nothing.
    const again = buildCollectionBundle(exported(), { serverUrl: FIXTURE_CTX.serverUrl, clock: FIXTURE_CTX.now }) as Bundle;
    const second = planImport(
      again.entry!.map((e) => e.resource as FhirResource),
      factsAfter(writes, JOB),
      OTHER,
      opts(JOB2),
    );
    expect(second.writes).toEqual([]);
    expect(second.report.byType.Encounter.matched).toBe(2);
    expect(second.report.byType.Observation.matched).toBe(6);
    expect(second.report.byType.DocumentReference.matched).toBeGreaterThan(0);
  });

  test("back into the same server: every row is recognised as its own, nothing is created", () => {
    const resources = exported();
    const facts = emptyFacts();
    for (const r of resources) if (r.id) facts.ownRowIds.add(r.id);
    for (const e of chartFixture.encounters ?? [])
      facts.encounterRows.set(e.id, { patientId: e.patientId, startAt: String(e.startAt) });
    const { writes, report } = planImport(resources, facts, SAME, { ...opts(), sourceSystem: SAME.serverUrl });
    expect(writes).toEqual([]);
    expect(report.byType.Encounter.matched).toBe(2);
    expect(report.byType.Observation.matched).toBe(6);
    // Prescription lines match their rows instead of becoming medicines.
    expect(report.byType.MedicationRequest.new).toBe(0);
  });

  test("this server's own prescription line whose row is gone is not made a medicine", () => {
    const resources = exported();
    const facts = emptyFacts();
    for (const r of resources) if (r.id && r.resourceType !== "MedicationRequest") facts.ownRowIds.add(r.id);
    const { writes, report } = planImport(resources, facts, SAME, { ...opts(), sourceSystem: SAME.serverUrl });
    // Only the reported medicines (intent plan, list rows left out of the facts on purpose) are
    // created; the 3 prescription lines and 2 medicine-order lines are skipped.
    const reported = new Set(
      chartFixture.listItems.filter((i) => i.kind === "medication" && i.status !== "entered_in_error").map((i) => i.id),
    );
    const created = writes.filter((w) => w.op === "create_item").map((w) => w.externalId);
    expect(created.length).toBeGreaterThan(0);
    expect(created.every((id) => reported.has(id))).toBe(true);
    expect(report.byType.MedicationRequest.skipped).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "own_order_line", count: 5 })]),
    );
  });
});
