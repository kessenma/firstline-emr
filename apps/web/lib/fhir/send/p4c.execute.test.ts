import { describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { RemoteError } from "../remote/types";
import { FakeOpenEmr } from "./fakeOpenEmr";
import { memoryLinkStore } from "./memoryStore";
import { ITEM_REASONS, replacedPrescriptionLocalId, sendPatient, type ExecuteDeps } from "./execute";
import { PRESCRIPTION_REASONS, PLAN_REASONS, type SendPatientData } from "./plan";
import { sendNotes, NOTE_REASONS } from "./notes";
import { LABS_REASONS } from "./labs";
import { patientRow, note } from "./testData";
import { labsLocalId, VISIT_REMOVED_PREFIX, VITAL_REASONS, type SendEncounterRow, type SendObservationRow, type SendPrescriptionRow } from "./visits";
import { rxLineId } from "../ids";
import type { SendSurgery } from "./types";

const SERVER = "https://firstline.example.org";
let clock = new Date("2026-12-13T12:00:00.000Z").getTime();
const now = () => new Date(clock);
const tick = (ms = 60_000) => {
  clock += ms;
};
const ctx = { serverUrl: SERVER, now };
const T = (s: string) => new Date(s);

const sendSurgery: SendSurgery = async (a) => ({ kind: "surgery", localId: a.item.id, outcome: "created" });

function setup() {
  const emr = new FakeOpenEmr({ clock: now });
  const links = memoryLinkStore([], now);
  const deps = (over: Partial<ExecuteDeps> = {}): ExecuteDeps => ({
    clients: { fhir: emr, api: emr },
    links,
    sendNotes,
    sendSurgery,
    overwrite: false,
    documentCategory: "medical_record",
    jobId: "00000000-0000-4000-8000-000000000001",
    now,
    syncedAt: now(),
    deadline: now().getTime() + 60_000,
    sleep: async () => undefined,
    retryDelaysMs: [1, 1, 1],
    prescriptionApi: true,
    ...over,
  });
  return { emr, links, deps };
}

function visit(patientId: string, over: Partial<SendEncounterRow> = {}): SendEncounterRow {
  return {
    id: randomUUID(),
    patientId,
    class: "AMB",
    status: "finished",
    startAt: T("2026-12-02T09:00:00.000Z"),
    endAt: T("2026-12-02T09:30:00.000Z"),
    reasonText: "Made-up check-up",
    recordedByName: "Dr Example",
    createdAt: T("2026-12-02T09:00:00.000Z"),
    updatedAt: T("2026-12-02T09:30:00.000Z"),
    ...over,
  };
}

function obs(patientId: string, encounterId: string | null, over: Partial<SendObservationRow>): SendObservationRow {
  return {
    id: randomUUID(),
    patientId,
    encounterId,
    category: "vital_signs",
    codeSystem: "http://loinc.org",
    code: null,
    text: "Vital",
    valueNum: null,
    unit: null,
    valueText: null,
    components: null,
    effectiveAt: T("2026-12-02T09:10:00.000Z"),
    status: "final",
    updatedAt: T("2026-12-02T09:10:00.000Z"),
    ...over,
  };
}

/** A made-up chart: an in-person visit with vitals and labs, a video visit, a two-line prescription. */
function chart() {
  const p = patientRow();
  const inPerson = visit(p.id);
  const video = visit(p.id, {
    class: "VR",
    startAt: T("2026-12-05T15:00:00.000Z"),
    endAt: T("2026-12-05T15:20:00.000Z"),
    reasonText: "Made-up video follow-up",
  });
  const planned = visit(p.id, { status: "planned", startAt: T("2026-12-20T10:00:00.000Z") });
  const vitals = {
    bp: obs(p.id, inPerson.id, { code: "85354-9", text: "Blood pressure", components: [{ code: "8480-6", value: 128, unit: "mm[Hg]" }, { code: "8462-4", value: 82, unit: "mm[Hg]" }] }),
    temp: obs(p.id, inPerson.id, { code: "8310-5", text: "Temperature", valueNum: 37.2, unit: "Cel" }),
    height: obs(p.id, inPerson.id, { code: "8302-2", text: "Height", valueNum: 175, unit: "cm" }),
    weight: obs(p.id, inPerson.id, { code: "29463-7", text: "Weight", valueNum: 70, unit: "kg" }),
    bmi: obs(p.id, inPerson.id, { code: "39156-5", text: "BMI", valueNum: 22.9, unit: "kg/m2" }),
    pulse: obs(p.id, video.id, { code: "8867-4", text: "Pulse", valueNum: 72, unit: "/min", effectiveAt: T("2026-12-05T15:05:00.000Z") }),
  };
  const labs = [
    obs(p.id, inPerson.id, { category: "laboratory", code: "4548-4", text: "HbA1c", valueNum: 5.4, unit: "%" }),
    obs(p.id, inPerson.id, { category: "laboratory", code: null, codeSystem: null, text: "Urinalysis", valueText: "Normal (made-up)" }),
  ];
  const rxId = randomUUID();
  const rx: SendPrescriptionRow = {
    id: rxId,
    patientId: p.id,
    rxOrderId: "RX-0001",
    prescribingDr: "Dr Example",
    prescribedDate: T("2026-12-02T09:20:00.000Z"),
    rxStatus: "active",
    cancelledAt: null,
    encounterId: inPerson.id,
    updatedAt: T("2026-12-02T09:20:00.000Z"),
    items: [
      { id: rxLineId(rxId, 0), position: 0, medicationText: "Made-up amoxicillin 500 mg", dosage: "1 capsule", frequency: "three times a day" },
      { id: rxLineId(rxId, 1), position: 1, medicationText: "Made-up paracetamol 500 mg", dosage: "1 tablet", frequency: "as needed" },
    ],
  };
  const tied = note(p.id, { encounterId: inPerson.id } as never);
  const data: SendPatientData = {
    patient: p,
    listItems: [],
    medOrders: [],
    notes: [tied],
    careTeamCount: 0,
    encounters: [inPerson, video, planned],
    observations: [...Object.values(vitals), ...labs],
    prescriptions: [rx],
  };
  return { data, p, inPerson, video, planned, vitals, labs, rx, tied };
}

const byKind = (items: Array<{ kind: string; outcome: string }>, kind: string) => items.filter((i) => i.kind === kind).map((i) => i.outcome);
const writes = (emr: FakeOpenEmr) => emr.count("create") + emr.count("update") + emr.count("uploadDocument");

describe("sending visits, vitals, labs, prescriptions and tied notes", () => {
  test("first send: visits with class, vitals inside them (no BMI), labs and note tied by eid, prescription lines", async () => {
    const { emr, links, deps } = setup();
    const c = chart();
    const r = await sendPatient(c.data, deps(), ctx);
    expect(r.status).toBe("done");
    expect(byKind(r.report.items, "visit")).toEqual(["created", "created", "not_sent"]);
    expect(r.report.items.find((i) => i.localId === c.planned.id)?.reason).toBe(PLAN_REASONS.visitNotSendable);
    const encounters = emr.all("Encounter");
    expect(encounters.map((e) => (e.resource as { class?: { code?: string } }).class?.code).sort()).toEqual(["AMB", "VR"]);
    // Firstline's clinician name travels in the reason (Q86).
    expect((encounters[0].resource as { reasonCode?: Array<{ text?: string }> }).reasonCode?.[0]?.text).toContain("recorded in Firstline by Dr Example");

    const vitals = Object.fromEntries(r.report.items.filter((i) => i.kind === "vital_sign").map((i) => [i.localId, i]));
    expect(vitals[c.vitals.bmi.id]).toMatchObject({ outcome: "not_sent", reason: VITAL_REASONS.bmi });
    for (const k of ["bp", "temp", "height", "weight", "pulse"] as const) expect(vitals[c.vitals[k].id].outcome).toBe("created");
    const stored = emr.all("Observation");
    expect(stored).toHaveLength(5);
    const bp = stored.find((o) => JSON.stringify(o.resource).includes("85354-9"))!.resource as { component?: unknown[]; valueQuantity?: unknown };
    expect(bp.component).toHaveLength(2);
    expect(bp.valueQuantity).toBeUndefined();
    // Each vital names the OpenEMR visit, not the Firstline one.
    const amb = encounters.find((e) => (e.resource as { class?: { code?: string } }).class?.code === "AMB")!;
    expect(stored.filter((o) => (o.resource as { encounter?: { reference?: string } }).encounter?.reference === `Encounter/${amb.id}`)).toHaveLength(4);

    // Labs: one document inside the in-person visit; the note too.
    const docs = [...emr.documents.values()].flat();
    const labsDoc = docs.find((d) => d.filename.startsWith("Firstline labs 2026-12-02 "))!;
    expect(labsDoc.filename).toMatch(/ v1\.txt$/);
    expect(emr.documentEid.get(labsDoc.id)).toBe(amb.altId);
    expect(emr.documentText.get(labsDoc.id)).toContain("HbA1c: 5.4 %");
    const noteDoc = docs.find((d) => d.filename.includes(c.tied.id.replace(/-/g, "").slice(0, 8)))!;
    expect(emr.documentEid.get(noteDoc.id)).toBe(amb.altId);
    expect(byKind(r.report.items, "note")).toEqual(["created"]);

    // Prescription lines: two community orders tied to the visit.
    const orders = emr.all("MedicationRequest");
    expect(orders).toHaveLength(2);
    for (const o of orders) expect((o.resource as { encounter?: { reference?: string } }).encounter?.reference).toBe(`Encounter/${amb.id}`);
    expect(byKind(r.report.items, "prescription")).toEqual(["created", "created"]);

    // The visit's link keeps OpenEMR's visit number.
    expect(links.rows.find((l) => l.localId === c.inPerson.id)?.altId).toBe(amb.altId);
  });

  test("sending again changes nothing; a changed vital is updated, not duplicated; the next send is quiet", async () => {
    const { emr, deps } = setup();
    const c = chart();
    await sendPatient(c.data, deps(), ctx);
    tick();
    const before = writes(emr);
    const again = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(writes(emr)).toBe(before);
    expect(again.report.items.filter((i) => i.outcome === "created" || i.outcome === "updated")).toEqual([]);

    tick();
    c.vitals.temp.valueNum = 38.1;
    c.vitals.temp.updatedAt = now();
    tick();
    const changed = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(changed.report.items.find((i) => i.localId === c.vitals.temp.id)?.outcome).toBe("updated");
    expect(emr.all("Observation")).toHaveLength(5);
    const temp = emr.all("Observation").find((o) => JSON.stringify(o.resource).includes("8310-5"))!.resource as { valueQuantity?: { value?: number } };
    expect(temp.valueQuantity?.value).toBe(38.1);

    // The update moved its form's lastUpdated; the siblings were re-read, so nothing is "changed in OpenEMR".
    tick();
    const quiet = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(quiet.report.items.filter((i) => i.outcome !== "unchanged" && i.outcome !== "not_sent")).toEqual([]);
    tick();
    c.vitals.weight.valueNum = 71;
    c.vitals.weight.updatedAt = now();
    tick();
    const sibling = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(sibling.report.items.find((i) => i.localId === c.vitals.weight.id)?.outcome).toBe("updated");
  });

  test("a vital removed after it was sent is reported, not sent (OpenEMR can't mark it, V24)", async () => {
    const { emr, deps } = setup();
    const c = chart();
    await sendPatient(c.data, deps(), ctx);
    tick();
    c.vitals.weight.status = "entered_in_error";
    c.vitals.weight.updatedAt = now();
    tick();
    const before = writes(emr);
    const r = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(r.report.items.find((i) => i.localId === c.vitals.weight.id)).toMatchObject({ outcome: "not_sent", reason: VITAL_REASONS.removedThere });
    expect(writes(emr)).toBe(before);
  });

  test("a visit removed after it was sent is renamed there, never deleted (Q38)", async () => {
    const { emr, deps } = setup();
    const c = chart();
    await sendPatient(c.data, deps(), ctx);
    tick();
    c.video.status = "entered_in_error";
    c.video.updatedAt = now();
    tick();
    const r = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(r.report.items.find((i) => i.localId === c.video.id)?.outcome).toBe("updated");
    const vr = emr.all("Encounter").find((e) => (e.resource as { class?: { code?: string } }).class?.code === "VR")!;
    expect((vr.resource as { reasonCode?: Array<{ text?: string }> }).reasonCode?.[0]?.text?.startsWith(VISIT_REMOVED_PREFIX)).toBe(true);
    expect(emr.all("Encounter")).toHaveLength(2);
  });

  test("a sent visit removed and then restored (Q95) gets its own name back on the next send", async () => {
    const { emr, deps } = setup();
    const c = chart();
    await sendPatient(c.data, deps(), ctx);
    const vrReason = () =>
      (emr.all("Encounter").find((e) => (e.resource as { class?: { code?: string } }).class?.code === "VR")!.resource as {
        reasonCode?: Array<{ text?: string }>;
      }).reasonCode?.[0]?.text ?? "";
    const sentName = vrReason();
    expect(sentName.startsWith(VISIT_REMOVED_PREFIX)).toBe(false);

    // Removed with its vital: the send renames the visit; the vital can't be marked (V24).
    tick();
    c.video.status = "entered_in_error";
    c.video.updatedAt = now();
    c.vitals.pulse.status = "entered_in_error";
    c.vitals.pulse.updatedAt = now();
    tick();
    const removed = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(vrReason()).toBe(`${VISIT_REMOVED_PREFIX}${sentName}`);
    expect(removed.report.items.find((i) => i.localId === c.vitals.pulse.id)).toMatchObject({ reason: VITAL_REASONS.removedThere });

    // Restored within the window: visit and vital as they were, with a newer updated_at.
    tick();
    c.video.status = "finished";
    c.video.updatedAt = now();
    c.vitals.pulse.status = "final";
    c.vitals.pulse.updatedAt = now();
    tick();
    const restored = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(restored.report.items.find((i) => i.localId === c.video.id)?.outcome).toBe("updated");
    expect(vrReason()).toBe(sentName);
    expect(["updated", "unchanged"]).toContain(restored.report.items.find((i) => i.localId === c.vitals.pulse.id)?.outcome);
    // Nothing made twice: still two visits and five vitals there.
    expect(emr.all("Encounter")).toHaveLength(2);
    expect(emr.all("Observation")).toHaveLength(5);

    tick();
    const quiet = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(quiet.report.items.filter((i) => i.outcome !== "unchanged" && i.outcome !== "not_sent")).toEqual([]);
  });

  test("a sent reading removed and brought back on its own (Q108): updated in place, nothing new", async () => {
    const { emr, deps } = setup();
    const c = chart();
    await sendPatient(c.data, deps(), ctx);
    const labDocs = () => [...emr.documents.values()].flat().filter((d) => d.filename.startsWith("Firstline labs "));
    expect(emr.all("Observation")).toHaveLength(5);
    expect(labDocs()).toHaveLength(1);

    // Removed: OpenEMR can't remove a vital, so it stays there; the labs document gets a new copy.
    tick();
    for (const o of [c.vitals.temp, c.labs[0]]) {
      o.status = "entered_in_error";
      o.updatedAt = now();
    }
    tick();
    const removed = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(removed.report.items.find((i) => i.localId === c.vitals.temp.id)).toMatchObject({ reason: VITAL_REASONS.removedThere });
    expect(labDocs()).toHaveLength(2);

    // Brought back with Undo: the vital is written over the one already there (same id), and the
    // labs document gets a copy with the result again.
    tick();
    for (const o of [c.vitals.temp, c.labs[0]]) {
      o.status = "final";
      o.updatedAt = now();
    }
    tick();
    const updates = emr.count("update");
    const back = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(back.report.items.find((i) => i.localId === c.vitals.temp.id)?.outcome).toBe("updated");
    expect(emr.count("update")).toBeGreaterThan(updates);
    expect(emr.all("Observation")).toHaveLength(5);
    expect(labDocs()).toHaveLength(3);
    expect(emr.documentText.get(labDocs()[2].id)).toContain("HbA1c: 5.4 %");

    tick();
    const quiet = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(quiet.report.items.filter((i) => i.outcome !== "unchanged" && i.outcome !== "not_sent")).toEqual([]);
  });

  test("a visit removed before its first send and restored (Q95) is sent as new", async () => {
    const { emr, deps } = setup();
    const c = chart();
    c.video.status = "entered_in_error";
    c.vitals.pulse.status = "entered_in_error";
    const first = await sendPatient(c.data, deps(), ctx);
    expect(first.report.items.find((i) => i.localId === c.video.id)).toMatchObject({ reason: PLAN_REASONS.removedBeforeSent });
    expect(emr.all("Encounter")).toHaveLength(1);

    tick();
    c.video.status = "finished";
    c.video.updatedAt = now();
    c.vitals.pulse.status = "final";
    c.vitals.pulse.updatedAt = now();
    tick();
    const next = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(next.report.items.find((i) => i.localId === c.video.id)?.outcome).toBe("created");
    expect(next.report.items.find((i) => i.localId === c.vitals.pulse.id)?.outcome).toBe("created");
    expect(emr.all("Encounter")).toHaveLength(2);
  });

  test("visit refused: its vitals and labs are skipped, the note goes untied and the prescription without it", async () => {
    const c = chart();
    const { emr: emr2, deps: deps2 } = setup();
    const orig = emr2.create.bind(emr2);
    emr2.create = async (res) => {
      if (res.resourceType === "Encounter" && (res as { class?: { code?: string } }).class?.code === "AMB") {
        throw new RemoteError("validation", "Encounter create refused (400): fields date", { status: 400, fields: ["date"] });
      }
      return orig(res);
    };
    const r2 = await sendPatient(c.data, deps2(), ctx);
    expect(r2.report.items.find((i) => i.localId === c.inPerson.id)?.outcome).toBe("refused");
    for (const k of ["bp", "temp", "height", "weight"] as const) {
      expect(r2.report.items.find((i) => i.localId === c.vitals[k].id)).toMatchObject({ outcome: "not_sent", reason: VITAL_REASONS.visitNotSent });
    }
    expect(r2.report.items.find((i) => i.localId === c.vitals.pulse.id)?.outcome).toBe("created");
    expect(r2.report.items.find((i) => i.localId === labsLocalId(c.inPerson.id))).toMatchObject({ outcome: "not_sent", reason: LABS_REASONS.visitNotSent });
    expect(r2.report.items.find((i) => i.localId === c.tied.id)).toMatchObject({ outcome: "created", reason: NOTE_REASONS.visitNotSent });
    const noteDoc = [...emr2.documents.values()].flat().find((d) => d.filename.includes(c.tied.id.replace(/-/g, "").slice(0, 8)))!;
    expect(emr2.documentEid.get(noteDoc.id)).toBeNull();
    const rx = r2.report.items.filter((i) => i.kind === "prescription");
    expect(rx.map((i) => [i.outcome, i.reason])).toEqual([
      ["created", PRESCRIPTION_REASONS.visitNotSent],
      ["created", PRESCRIPTION_REASONS.visitNotSent],
    ]);
    for (const o of emr2.all("MedicationRequest")) expect((o.resource as { encounter?: unknown }).encounter).toBeUndefined();
  });

  test("an interrupted visit create is found again by date and reason, and its eid read back", async () => {
    const { emr, links, deps } = setup();
    const c = chart();
    c.data.encounters = [c.inPerson];
    emr.afterCreate = (_res, resource) => {
      if (resource.resourceType === "Encounter") throw new Error("crash after the answer");
    };
    await expect(sendPatient(c.data, deps(), ctx)).rejects.toThrow("crash after the answer");
    expect(links.rows.find((l) => l.localId === c.inPerson.id)?.pending).toBe(true);
    emr.afterCreate = null;
    tick();
    const r = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(r.report.items.find((i) => i.localId === c.inPerson.id)).toMatchObject({ outcome: "created", reason: ITEM_REASONS.recovered });
    expect(emr.all("Encounter")).toHaveLength(1);
    expect(emr.count("encounterNumber")).toBe(1);
    const link = links.rows.find((l) => l.localId === c.inPerson.id)!;
    expect(link.altId).toBe(emr.all("Encounter")[0].altId);
    expect(r.report.items.filter((i) => i.kind === "vital_sign" && i.outcome === "created")).toHaveLength(4);
  });

  test("a vital whose answer was lost is found by code, visit and time instead of being posted twice", async () => {
    const { emr, deps } = setup();
    const c = chart();
    c.data.encounters = [c.inPerson];
    let failed = false;
    const orig = emr.create.bind(emr);
    emr.create = async (res) => {
      const out = await orig(res);
      if (!failed && res.resourceType === "Observation" && JSON.stringify(res).includes("8310-5")) {
        failed = true;
        throw new RemoteError("transient", "Observation create: server error (500)", { status: 500 });
      }
      return out;
    };
    const r = await sendPatient(c.data, deps(), ctx);
    expect(r.report.items.find((i) => i.localId === c.vitals.temp.id)).toMatchObject({ outcome: "created", reason: ITEM_REASONS.recovered });
    expect(emr.all("Observation").filter((o) => JSON.stringify(o.resource).includes("8310-5"))).toHaveLength(1);
  });

  test("a vital OpenEMR refuses is reported refused; the visit's other vitals still go", async () => {
    const { emr, deps } = setup();
    const c = chart();
    const orig = emr.create.bind(emr);
    emr.create = async (res) => {
      if (res.resourceType === "Observation" && JSON.stringify(res).includes("8302-2")) {
        throw new RemoteError("validation", "Observation create refused (400): fields valueQuantity", { status: 400, fields: ["valueQuantity"] });
      }
      return orig(res);
    };
    const r = await sendPatient(c.data, deps(), ctx);
    expect(r.report.items.find((i) => i.localId === c.vitals.height.id)?.outcome).toBe("refused");
    for (const k of ["bp", "temp", "weight", "pulse"] as const) expect(r.report.items.find((i) => i.localId === c.vitals[k].id)?.outcome).toBe("created");
    expect(r.status).toBe("done");
  });

  test("a vital OpenEMR can't store is skipped with the reason, not the visit", async () => {
    const { emr, deps } = setup();
    const c = chart();
    c.vitals.height.valueNum = 0;
    c.vitals.temp.valueNum = 60;
    const r = await sendPatient(c.data, deps(), ctx);
    expect(r.report.items.find((i) => i.localId === c.vitals.height.id)).toMatchObject({ outcome: "not_sent", reason: VITAL_REASONS.notPositive });
    expect(r.report.items.find((i) => i.localId === c.vitals.temp.id)).toMatchObject({ outcome: "not_sent", reason: VITAL_REASONS.tooLarge });
    expect(r.report.items.find((i) => i.localId === c.inPerson.id)?.outcome).toBe("created");
    expect(emr.all("Observation")).toHaveLength(3);
  });

  test("a cancelled prescription is created, then set cancelled; a removed line is cancelled there", async () => {
    const { emr, deps } = setup();
    const c = chart();
    c.rx.cancelledAt = T("2026-12-03T08:00:00.000Z");
    const r = await sendPatient(c.data, deps(), ctx);
    expect(byKind(r.report.items, "prescription")).toEqual(["created", "created"]);
    for (const o of emr.all("MedicationRequest")) expect((o.resource as { status?: string }).status).toBe("cancelled");

    // Reopened with three lines, sent, then edited down to two.
    tick();
    c.rx.cancelledAt = null;
    c.rx.items.push({ id: rxLineId(c.rx.id, 2), position: 2, medicationText: "Made-up ibuprofen 200 mg", dosage: "1 tablet", frequency: "twice a day" });
    c.rx.updatedAt = now();
    tick();
    await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(emr.all("MedicationRequest")).toHaveLength(3);
    tick();
    c.rx.items.pop();
    c.rx.updatedAt = now();
    tick();
    const edited = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(edited.report.items.find((i) => i.localId === rxLineId(c.rx.id, 2))).toMatchObject({ outcome: "updated", reason: PRESCRIPTION_REASONS.removed });
    const third = emr.all("MedicationRequest").find((o) => JSON.stringify(o.resource).includes("ibuprofen"))!;
    expect((third.resource as { status?: string }).status).toBe("cancelled");
    expect(emr.all("MedicationRequest")).toHaveLength(3);
    tick();
    const after = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(after.report.items.find((i) => i.localId === rxLineId(c.rx.id, 2))?.outcome).toBe("unchanged");
  });

  test("prescriptions go through OpenEMR's prescription API with their dose (Q109); a re-send makes nothing", async () => {
    const { emr, links, deps } = setup();
    const c = chart();
    const r = await sendPatient(c.data, deps(), ctx);
    expect(byKind(r.report.items, "prescription")).toEqual(["created", "created"]);
    expect(emr.count("createPrescription")).toBe(2);
    expect(emr.count("create", "MedicationRequest")).toBe(0);
    const line0 = links.rows.find((l) => l.localId === rxLineId(c.rx.id, 0))!;
    expect(emr.rxDosage.get(line0.externalId)).toBe("1 capsule, three times a day");
    // Filed under the in-person visit by its number.
    const amb = emr.all("Encounter").find((e) => (e.resource as { class?: { code?: string } }).class?.code === "AMB")!;
    expect(emr.rxEncounter.get(line0.externalId)).toBe(amb.altId);
    // One PUT after each create gives a version that doesn't move on reads.
    expect(line0.version).toBeTruthy();
    expect(line0.altId).toBeTruthy();

    tick();
    const again = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(byKind(again.report.items, "prescription")).toEqual(["unchanged", "unchanged"]);
    expect(emr.count("createPrescription")).toBe(2);
    expect(emr.all("MedicationRequest")).toHaveLength(2);
  });

  test("a changed dose stops the old prescription there and adds one; other changes update in place (Q109)", async () => {
    const { emr, links, deps } = setup();
    const c = chart();
    await sendPatient(c.data, deps(), ctx);
    const lineId = rxLineId(c.rx.id, 0);
    const first = links.rows.find((l) => l.localId === lineId)!.externalId;

    // The name only: same record, updated over FHIR.
    tick();
    c.rx.items[0] = { ...c.rx.items[0], medicationText: "Made-up amoxicillin 250 mg", updatedAt: now() };
    tick();
    const renamed = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(renamed.report.items.find((i) => i.localId === lineId)).toMatchObject({ outcome: "updated" });
    expect(links.rows.find((l) => l.localId === lineId)!.externalId).toBe(first);
    expect(emr.count("createPrescription")).toBe(2);

    // The frequency: OpenEMR can't change the dose column, so the old one is stopped, a new one added.
    tick();
    c.rx.items[0] = { ...c.rx.items[0], frequency: "twice a day", updatedAt: now() };
    tick();
    const changed = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(changed.report.items.find((i) => i.localId === lineId)).toMatchObject({ outcome: "updated", reason: PRESCRIPTION_REASONS.replaced });
    const second = links.rows.find((l) => l.localId === lineId)!;
    expect(second.externalId).not.toBe(first);
    expect(second.pending).toBe(false);
    expect(emr.rxDosage.get(second.externalId)).toBe("1 capsule, twice a day");
    expect((emr.get("MedicationRequest", first)!.resource as { status?: string }).status).toBe("stopped");
    // The stopped one stays linked as sent from Firstline.
    expect(links.rows.find((l) => l.externalId === first)?.localId).toBe(replacedPrescriptionLocalId(lineId, first));
    const active = emr.all("MedicationRequest").filter((m) => (m.resource as { status?: string }).status === "active");
    expect(active).toHaveLength(2);

    tick();
    const quiet = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(byKind(quiet.report.items, "prescription")).toEqual(["unchanged", "unchanged"]);
    expect(emr.count("createPrescription")).toBe(3);
  });

  test("without the prescription permission new lines wait for a new sign-in; the rest still goes (Q109)", async () => {
    const { emr, deps } = setup();
    const c = chart();
    const r = await sendPatient(c.data, deps({ prescriptionApi: false }), ctx);
    expect(r.report.items.filter((i) => i.kind === "prescription")).toEqual([
      { kind: "prescription", localId: rxLineId(c.rx.id, 0), outcome: "not_sent", reason: PRESCRIPTION_REASONS.signInAgain },
      { kind: "prescription", localId: rxLineId(c.rx.id, 1), outcome: "not_sent", reason: PRESCRIPTION_REASONS.signInAgain },
    ]);
    expect(emr.all("MedicationRequest")).toHaveLength(0);
    expect(byKind(r.report.items, "visit")).toEqual(["created", "created", "not_sent"]);
    // Signed in again: they go, once.
    tick();
    const later = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(byKind(later.report.items, "prescription")).toEqual(["created", "created"]);
    expect(emr.all("MedicationRequest")).toHaveLength(2);
  });

  test("a prescription create interrupted after OpenEMR saved it is found, not made twice (Q109)", async () => {
    const { emr, deps } = setup();
    const c = chart();
    let crash = true;
    emr.afterCreate = (_res, resource) => {
      if (crash && resource.resourceType === "MedicationRequest") {
        crash = false;
        throw new Error("made-up crash after the answer");
      }
    };
    await expect(sendPatient(c.data, deps(), ctx)).rejects.toThrow("made-up crash");
    tick();
    const r = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(r.report.items.find((i) => i.localId === rxLineId(c.rx.id, 0))).toMatchObject({ outcome: "created", reason: ITEM_REASONS.recovered });
    expect(emr.all("MedicationRequest")).toHaveLength(2);
  });

  test("changed labs send a new copy (v2) inside the visit; unchanged ones send nothing", async () => {
    const { emr, deps } = setup();
    const c = chart();
    await sendPatient(c.data, deps(), ctx);
    tick();
    c.labs[0].valueNum = 5.9;
    c.labs[0].updatedAt = now();
    tick();
    const r = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(r.report.items.find((i) => i.localId === labsLocalId(c.inPerson.id))?.outcome).toBe("updated");
    const names = [...emr.documents.values()].flat().map((d) => d.filename).filter((n) => n.startsWith("Firstline labs"));
    expect(names.map((n) => n.slice(-6))).toEqual(["v1.txt", "v2.txt"]);
  });

  test("a note already sent without its visit is not uploaded again just to tie it (Q81)", async () => {
    const { emr, deps } = setup();
    const c = chart();
    const untied = { ...c.tied, encounterId: null };
    await sendPatient({ ...c.data, notes: [untied] }, deps(), ctx);
    tick();
    const uploads = emr.count("uploadDocument");
    const r = await sendPatient(c.data, deps({ syncedAt: now() }), ctx);
    expect(r.report.items.find((i) => i.localId === c.tied.id)?.outcome).toBe("unchanged");
    expect(emr.count("uploadDocument")).toBe(uploads);
  });
});
