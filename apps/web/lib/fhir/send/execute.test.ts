import { describe, expect, test } from "bun:test";
import { RemoteError } from "../remote/types";
import { PinnedCertificateError, PIN_MESSAGES } from "../remote/pinnedCert";
import type { MedicationRequest, Patient } from "../types";
import { FakeOpenEmr } from "./fakeOpenEmr";
import { memoryLinkStore, type MemoryLinkStore } from "./memoryStore";
import { ITEM_REASONS, runPlan, sendPatient, SendStopped, STOP_MESSAGES, type ExecuteDeps } from "./execute";
import { buildSendPlan, planLocalIds, type FhirWrite, type SendPatientData } from "./plan";
import { item, note, order, patientRow } from "./testData";
import type { SendNotes, SendSurgery } from "./types";

const SERVER = "https://firstline.example.org";
let clock = new Date("2026-12-13T12:00:00.000Z").getTime();
const now = () => new Date(clock);
const ctx = { serverUrl: SERVER, now };

function setup(opts: { search?: boolean } = {}) {
  const emr = new FakeOpenEmr({ search: opts.search, clock: now });
  const links = memoryLinkStore([], now);
  const sleeps: number[] = [];
  const surgeryCalls: Array<{ pid: string; patientExternalId: string }> = [];
  const noteCalls: Array<{ pid: string; count: number; category: string }> = [];
  const sendSurgery: SendSurgery = async (a) => {
    surgeryCalls.push({ pid: a.pid, patientExternalId: a.patientExternalId });
    return { kind: "surgery", localId: a.item.id, outcome: "created" };
  };
  const sendNotes: SendNotes = async (a) => {
    noteCalls.push({ pid: a.pid, count: a.notes.length, category: a.category });
    return a.notes.map((n) => ({ kind: "note", localId: n.id, outcome: "created" as const }));
  };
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
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    ...over,
  });
  return { emr, links, deps, sleeps, surgeryCalls, noteCalls };
}

function chart(): SendPatientData {
  const p = patientRow({ diagnosis: "Made-up diagnosis" });
  return {
    patient: p,
    listItems: [
      item(p.id, "problem", "Made-up problem one"),
      item(p.id, "problem", "Made-up problem two", { startDate: "2021-04-05" }),
      item(p.id, "allergy", "Made-up allergen", { reaction: "Rash", startDate: "2010-01-01" }),
      item(p.id, "medication", "Made-up medicine", { doseText: "1 tab" }),
      item(p.id, "surgery", "Made-up surgery"),
      item(p.id, "family_history", "Made-up relative item"),
    ],
    medOrders: [order(p.id, [{ _id: "1", medication: "Made-up drug", dosage: "1 tab", frequency: "daily", quantity: "10" }])],
    notes: [note(p.id)],
    prescriptionIds: [],
    careTeamCount: 0,
  };
}

const outcomes = (r: { items: Array<{ kind: string; outcome: string }> }) => r.items.map((i) => `${i.kind}:${i.outcome}`);
const creates = (emr: FakeOpenEmr) =>
  emr.count("create") + emr.count("createMedication");

function linkFor(links: MemoryLinkStore, localId: string) {
  return links.rows.find((r) => r.localId === localId);
}

describe("sending one patient", () => {
  test("first send creates everything in order, stores ids, pid and versions", async () => {
    const { emr, links, deps, surgeryCalls, noteCalls } = setup();
    const data = chart();
    const r = await sendPatient(data, deps(), ctx);
    expect(r.status).toBe("done");
    expect(outcomes(r.report)).toEqual([
      "patient:created",
      "diagnosis:created",
      "problem:created",
      "problem:created",
      "allergy:created",
      "medication:created",
      "med_order:created",
      "surgery:created",
      "note:created",
      "summary:created",
    ]);
    expect(emr.all("Patient")).toHaveLength(1);
    expect(emr.all("Condition")).toHaveLength(3);
    expect(emr.all("AllergyIntolerance")).toHaveLength(1);
    expect(emr.all("MedicationRequest")).toHaveLength(2); // the medicine (list) and the order line
    const patientLink = linkFor(links, data.patient.id)!;
    expect(patientLink.altId).toBe("1"); // OpenEMR's pid
    expect(r.report.externalId).toBe(patientLink.externalId);
    expect(links.rows.every((l) => !l.pending && l.owned && l.version)).toBe(true);
    expect(surgeryCalls).toEqual([{ pid: "1", patientExternalId: patientLink.externalId }]);
    expect(noteCalls).toEqual([{ pid: "1", count: 1, category: "medical_record" }]);
    // Medicine through OpenEMR's medication list, never as a FHIR prescription (V3, Q19).
    expect(emr.count("createMedication")).toBe(1);
    expect(emr.calls.filter((c) => c.op === "create" && c.resourceType === "MedicationRequest")).toHaveLength(1);
    // Every condition reached OpenEMR with a full start date.
    for (const c of emr.all("Condition")) expect((c.resource as { onsetDateTime?: string }).onsetDateTime).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("sending again creates nothing; an edit here is an update with a version check", async () => {
    const { emr, links, deps } = setup();
    const data = chart();
    await sendPatient(data, deps(), ctx);
    const before = creates(emr);
    clock += 60_000;
    const again = await sendPatient(data, deps({ syncedAt: now() }), ctx);
    expect(creates(emr)).toBe(before);
    expect(again.report.items.filter((i) => i.outcome !== "not_sent").every((i) => i.outcome === "unchanged" || i.kind === "surgery" || i.kind === "note")).toBe(true);

    const prob = data.listItems[0];
    prob.text = "Made-up problem one, edited";
    prob.updatedAt = new Date(clock + 1000);
    clock += 60_000;
    const third = await sendPatient(data, deps({ syncedAt: now() }), ctx);
    expect(third.report.items.find((i) => i.localId === prob.id)?.outcome).toBe("updated");
    expect(creates(emr)).toBe(before);
    const l = linkFor(links, prob.id)!;
    expect(l.version).toBe(emr.get("Condition", l.externalId)!.lastUpdated);
  });

  test("version conflict: changed in OpenEMR is skipped, unless overwrite", async () => {
    const { emr, links, deps } = setup();
    const data = chart();
    await sendPatient(data, deps(), ctx);
    const prob = data.listItems[0];
    const l = linkFor(links, prob.id)!;
    emr.editThere("Condition", l.externalId);
    prob.updatedAt = new Date(clock + 5_000);
    clock += 60_000;
    const r = await sendPatient(data, deps({ syncedAt: now() }), ctx);
    const it = r.report.items.find((i) => i.localId === prob.id)!;
    expect(it).toEqual({ kind: "problem", localId: prob.id, outcome: "changed_there", reason: ITEM_REASONS.changedThere });
    expect(emr.count("update", "Condition")).toBe(0);

    const r2 = await sendPatient(data, deps({ syncedAt: now(), overwrite: true }), ctx);
    expect(r2.report.items.find((i) => i.localId === prob.id)).toMatchObject({ outcome: "updated", reason: ITEM_REASONS.overwrote });
    expect(linkFor(links, prob.id)!.version).toBe(emr.get("Condition", l.externalId)!.lastUpdated);
  });

  test("mixed success and refusal in one patient: the refused item is reported, the rest goes", async () => {
    const { emr, links, deps } = setup();
    const data = chart();
    emr.refuseTitles.add("Made-up problem two");
    const r = await sendPatient(data, deps(), ctx);
    expect(r.status).toBe("done");
    const refused = r.report.items.filter((i) => i.outcome === "refused");
    expect(refused).toEqual([{ kind: "problem", localId: data.listItems[1].id, outcome: "refused", reason: "OpenEMR refused it: Condition: refused" }]);
    expect(JSON.stringify(r.report)).not.toContain("made-up server text");
    expect(r.report.items.filter((i) => i.outcome === "created")).toHaveLength(9);
    // No link (not even a pending one) is left for the refused item.
    expect(linkFor(links, data.listItems[1].id)).toBeUndefined();
  });

  test("a refused patient sends nothing else", async () => {
    const { emr, deps } = setup();
    const data = chart();
    emr.fail("create", () => new RemoteError("validation", "Patient: last name too short", { status: 400, fields: ["lname"] }));
    const r = await sendPatient(data, deps(), ctx);
    expect(r.report.items[0]).toMatchObject({ kind: "patient", outcome: "refused" });
    expect(r.report.items.slice(1).filter((i) => i.kind !== "family_history").every((i) => i.outcome === "not_sent" && i.reason === ITEM_REASONS.patientNotAccepted)).toBe(true);
    expect(emr.all("Condition")).toHaveLength(0);
  });

  test("crash between the answer and the id write: the rerun finds the record, no second create", async () => {
    const { emr, links, deps } = setup();
    const data = chart();
    // Simulate the process dying after OpenEMR answered the third create (the first problem).
    let n = 0;
    emr.afterCreate = () => {
      n++;
      if (n === 3) throw new Error("process died");
    };
    await expect(sendPatient(data, deps(), ctx)).rejects.toThrow("process died");
    const prob = data.listItems[0];
    expect(linkFor(links, prob.id)).toMatchObject({ pending: true, externalId: `pending:${prob.id}` });
    expect(emr.all("Condition")).toHaveLength(2); // diagnosis + the problem that "died"

    emr.afterCreate = null;
    clock += 60_000;
    const r = await sendPatient(data, deps({ syncedAt: now() }), ctx);
    expect(r.report.items.find((i) => i.localId === prob.id)).toMatchObject({ outcome: "created", reason: ITEM_REASONS.recovered });
    expect(emr.all("Condition")).toHaveLength(3); // still one per problem
    expect(linkFor(links, prob.id)).toMatchObject({ pending: false });
    expect(linkFor(links, prob.id)!.externalId).toBe(emr.all("Condition").find((c) => (c.resource as { code?: { text?: string } }).code?.text === prob.text)!.id);
  });

  test("crash right after the patient was created: found again by record number", async () => {
    const { emr, links, deps } = setup();
    const data = chart();
    emr.afterCreate = () => {
      throw new Error("process died");
    };
    await expect(sendPatient(data, deps(), ctx)).rejects.toThrow("process died");
    emr.afterCreate = null;
    const r = await sendPatient(data, deps(), ctx);
    expect(r.report.items[0]).toMatchObject({ kind: "patient", outcome: "created", reason: ITEM_REASONS.recovered });
    expect(emr.all("Patient")).toHaveLength(1);
    expect(emr.calls.find((c) => c.op === "search")).toBeTruthy();
    expect(linkFor(links, data.patient.id)!.altId).toBe("1"); // pid read once through the own API
  });

  test("recovery: an older look-alike typed into OpenEMR doesn't block; two recent ones are left failed", async () => {
    const { emr, links, deps } = setup();
    const data = chart();
    await sendPatient({ ...data, listItems: [], medOrders: [], notes: [], patient: { ...data.patient, diagnosis: null } }, deps(), ctx);
    const pExt = linkFor(links, data.patient.id)!.externalId;
    const lookAlike = () =>
      emr.create({ resourceType: "Condition", code: { text: "Made-up problem one" }, onsetDateTime: "2020-01-01", subject: { reference: `Patient/${pExt}` } } as never);
    await lookAlike(); // long before
    clock += 3_600_000;
    let n = 0;
    emr.afterCreate = () => {
      if (++n === 2) throw new Error("process died"); // diagnosis, then problem one
    };
    await expect(sendPatient(data, deps({ syncedAt: now() }), ctx)).rejects.toThrow("process died");
    emr.afterCreate = null;
    const prob = data.listItems[0];
    const before = emr.all("Condition").length;
    const r = await sendPatient(data, deps({ syncedAt: now() }), ctx);
    expect(r.report.items.find((i) => i.localId === prob.id)).toMatchObject({ outcome: "created", reason: ITEM_REASONS.recovered });
    expect(emr.all("Condition").length).toBe(before + 1); // only problem two is new

    // Same again, but someone adds the same problem right after the interrupted create.
    const s2 = setup();
    const d2 = chart();
    let m = 0;
    s2.emr.afterCreate = () => {
      if (++m === 3) throw new Error("process died"); // patient, diagnosis, problem one
    };
    await expect(sendPatient(d2, s2.deps(), ctx)).rejects.toThrow("process died");
    s2.emr.afterCreate = null;
    const p2 = linkFor(s2.links, d2.patient.id)!.externalId;
    await s2.emr.create({ resourceType: "Condition", code: { text: "Made-up problem one" }, onsetDateTime: "2020-01-01", subject: { reference: `Patient/${p2}` } } as never);
    const count = s2.emr.all("Condition").length;
    const r2 = await sendPatient(d2, s2.deps(), ctx);
    expect(r2.report.items.find((i) => i.localId === d2.listItems[0].id)).toMatchObject({ outcome: "failed", reason: ITEM_REASONS.recoverAmbiguous });
    expect(s2.emr.all("Condition").length).toBe(count + 1); // problem two only
    expect(linkFor(s2.links, d2.listItems[0].id)!.pending).toBe(true);
  });

  test("an interrupted create Firstline can't check is left failed, never created twice", async () => {
    const { emr, deps } = setup({ search: false });
    const data = chart();
    emr.afterCreate = () => {
      throw new Error("process died");
    };
    await expect(sendPatient(data, deps(), ctx)).rejects.toThrow();
    emr.afterCreate = null;
    const r = await sendPatient(data, deps(), ctx);
    expect(r.report.items[0]).toMatchObject({ kind: "patient", outcome: "failed", reason: ITEM_REASONS.recoverCannot });
    expect(emr.all("Patient")).toHaveLength(1);
  });

  test("a timeout after OpenEMR saved the create is looked for before trying again", async () => {
    const { emr, deps } = setup();
    const data = chart();
    // Answer lost on the way back (no HTTP status): the record exists.
    emr.fail("create", () => new RemoteError("transient", "Timed out"), 1, { afterWork: true });
    const r = await sendPatient(data, deps(), ctx);
    expect(r.report.items[0]).toMatchObject({ kind: "patient", outcome: "created" });
    expect(emr.all("Patient")).toHaveLength(1);
  });

  test("transient errors are retried three times with backoff, then the patient pauses", async () => {
    const { emr, deps, sleeps } = setup();
    const data = chart();
    emr.fail("create", () => new RemoteError("transient", "Busy", { status: 503, retryAfter: 2 }), 2);
    const ok = await sendPatient(data, deps(), ctx);
    expect(ok.status).toBe("done");
    expect(sleeps).toEqual([2000, 2000]);
    expect(emr.all("Patient")).toHaveLength(1);

    const s2 = setup();
    s2.emr.fail("create", () => new RemoteError("transient", "Busy", { status: 503 }), 10);
    const paused = await sendPatient(chart(), s2.deps(), ctx);
    expect(paused.status).toBe("paused");
    expect(s2.sleeps).toEqual([500, 1000, 2000]);
    expect(s2.emr.count("create")).toBe(4);
  });

  test("auth errors stop with a content-free message and the report so far", async () => {
    const { emr, deps } = setup();
    const data = chart();
    emr.fail("createMedication", () => new RemoteError("auth", "Token revoked", { status: 401 }));
    const err = await sendPatient(data, deps(), ctx).catch((e) => e);
    expect(err).toBeInstanceOf(SendStopped);
    expect(err.message).toBe(STOP_MESSAGES.auth);
    expect(outcomes(err.report).slice(0, 5)).toEqual(["patient:created", "diagnosis:created", "problem:created", "problem:created", "allergy:created"]);
  });

  test("a refused trusted certificate (Q35) stops with its own reason; other connection errors don't", async () => {
    const { emr, deps } = setup();
    emr.fail("createMedication", () => new PinnedCertificateError("changed", PIN_MESSAGES.changed));
    const err = await sendPatient(chart(), deps(), ctx).catch((e) => e);
    expect(err).toBeInstanceOf(SendStopped);
    expect(err.kind).toBe("connection");
    expect(err.message).toBe(PIN_MESSAGES.changed);
    expect(err.report).not.toBeNull();
    const s2 = setup();
    s2.emr.fail("createMedication", () => new RemoteError("connection", "no route"));
    const err2 = await sendPatient(chart(), s2.deps(), ctx).catch((e) => e);
    expect(err2.message).toBe(STOP_MESSAGES.connection);
  });

  test("the step budget: stops between writes, at least one write per call", async () => {
    const { emr, deps } = setup();
    const data = chart();
    const r = await sendPatient(data, deps({ deadline: 0 }), ctx);
    expect(r.status).toBe("out_of_time");
    expect(outcomes(r.report)).toEqual(["patient:created"]);
    const r2 = await sendPatient(data, deps({ deadline: now().getTime() + 60_000 }), ctx);
    expect(r2.status).toBe("done");
    expect(emr.all("Patient")).toHaveLength(1);
  });

  test("an entered-in-error problem sent before is sent as entered-in-error", async () => {
    const { emr, links, deps } = setup();
    const data = chart();
    await sendPatient(data, deps(), ctx);
    const prob = data.listItems[0];
    prob.status = "entered_in_error";
    prob.updatedAt = new Date(clock + 1000);
    clock += 60_000;
    const r = await sendPatient(data, deps({ syncedAt: now() }), ctx);
    expect(r.report.items.find((i) => i.localId === prob.id)?.outcome).toBe("updated");
    const stored = emr.get("Condition", linkFor(links, prob.id)!.externalId)!.resource as { verificationStatus?: { coding?: Array<{ code?: string }> } };
    expect(stored.verificationStatus?.coding?.[0].code).toBe("entered-in-error");
  });

  test("removed in OpenEMR: the update fails and nothing is created again", async () => {
    const { emr, links, deps } = setup();
    const data = chart();
    await sendPatient(data, deps(), ctx);
    const prob = data.listItems[0];
    emr.records.delete(`Condition/${linkFor(links, prob.id)!.externalId}`);
    prob.updatedAt = new Date(clock + 1000);
    clock += 60_000;
    const r = await sendPatient(data, deps({ syncedAt: now() }), ctx);
    expect(r.report.items.find((i) => i.localId === prob.id)).toMatchObject({ outcome: "failed", reason: ITEM_REASONS.goneThere });
    expect(emr.all("Condition")).toHaveLength(2);
  });

  test("no lastUpdated in the create answer: the record is re-read for its version", async () => {
    const { emr, links, deps } = setup();
    emr.returnLastUpdated = false;
    const data = chart();
    await sendPatient(data, deps(), ctx);
    const l = linkFor(links, data.listItems[0].id)!;
    expect(l.version).toBe(emr.get("Condition", l.externalId)!.lastUpdated);
  });

  test("a stopped MedicationRequest is created, then updated with its status, then re-read", async () => {
    const { emr, links, deps } = setup();
    const p = patientRow();
    const data: SendPatientData = {
      patient: p,
      listItems: [],
      medOrders: [order(p.id, [{ _id: "1", medication: "Made-up drug", dosage: "1 tab", frequency: "daily", quantity: "5" }])],
      notes: [],
      prescriptionIds: [],
      careTeamCount: 0,
    };
    const known = await links.load(planLocalIds(data, ctx));
    const plan = buildSendPlan(data, known, ctx);
    const step = plan.steps[1] as FhirWrite;
    (step.resource as MedicationRequest).status = "stopped";
    step.statusAfterCreate = "stopped";
    emr.returnLastUpdated = false;
    const r = await runPlan(plan, data, known, deps());
    expect(r.report.items[1]).toEqual({ kind: "med_order", localId: step.localId, outcome: "created" });
    const l = linkFor(links, step.localId)!;
    const rec = emr.get("MedicationRequest", l.externalId)!;
    expect((rec.resource as MedicationRequest).status).toBe("stopped");
    expect(emr.calls.filter((c) => c.resourceType === "MedicationRequest").map((c) => c.op)).toEqual(["create", "read", "update", "read"]);
    expect(l.version).toBe(rec.lastUpdated);
  });

  test("the record number reaches OpenEMR as its pubpid identifier and the phone is kept", async () => {
    const { emr, deps } = setup();
    await sendPatient(chart(), deps(), ctx);
    const stored = emr.all("Patient")[0].resource as Patient;
    expect(stored.identifier?.[0].value).toBe("000123");
    expect(stored.telecom?.find((t) => t.system === "phone")?.use).toBe("mobile");
  });

  test("a patient that came from OpenEMR isn't changed, but new Firstline items are added", async () => {
    const { emr, links, deps } = setup();
    const p = patientRow();
    const created = await emr.create({
      resourceType: "Patient",
      name: [{ use: "official", family: "Testperson", given: ["Layla"] }],
      gender: "female",
      birthDate: "1990-05-15",
    } as Patient);
    links.rows.push({
      resourceType: "Patient", localId: p.id, externalId: created.id, altId: null, version: created.lastUpdated,
      lastSyncedAt: new Date(0), owned: false, pending: false, createdAt: new Date(0),
    });
    const data: SendPatientData = { patient: p, listItems: [item(p.id, "medication", "Made-up medicine")], medOrders: [], notes: [], prescriptionIds: [], careTeamCount: 0 };
    const r = await sendPatient(data, deps(), ctx);
    expect(outcomes(r.report)).toEqual(["patient:unchanged", "medication:created"]);
    expect(emr.count("update", "Patient")).toBe(0);
    expect(linkFor(links, p.id)!.altId).toBe(created.altId); // pid read once and kept
  });
});
