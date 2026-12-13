import { describe, expect, test } from "bun:test";
import { RemoteError } from "../remote/types";
import { FakeOpenEmr } from "./fakeOpenEmr";
import { memoryLinkStore } from "./memoryStore";
import { sendPatient, type ExecuteDeps } from "./execute";
import { sendNotes } from "./notes";
import { sendSurgery } from "./surgeries";
import { item, note, patientData, T0 } from "./testData";

// P3-G's senders inside P3-C's per-patient run (execute.ts), against the in-memory OpenEMR.

const SERVER = "https://firstline.example.org";
const now = () => new Date("2026-12-13T12:00:00.000Z");
const ctx = { serverUrl: SERVER, now };

function deps(emr: FakeOpenEmr, links = memoryLinkStore([], now)): ExecuteDeps {
  return {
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
    sleep: async () => {},
  };
}

describe("notes and surgeries in a patient send", () => {
  test("first send uploads notes and creates the surgery; the second adds nothing", async () => {
    const data = patientData();
    data.listItems = [item(data.patient.id, "surgery", "Made-up hernia repair", { startDate: "2019-03-04" })];
    data.notes = [note(data.patient.id), note(data.patient.id, { noteType: "patient_call", content: { segments: [] } })];
    const emr = new FakeOpenEmr();
    const links = memoryLinkStore([], now);
    const r1 = await sendPatient(data, deps(emr, links), ctx);
    expect(r1.report.items.map((i) => `${i.kind}:${i.outcome}`)).toEqual([
      "patient:created",
      "surgery:created",
      "note:created",
      "note:created",
    ]);
    const docs = await emr.listDocuments([...emr.records.values()].find((r) => r.resourceType === "Patient")!.altId, "medical_record");
    expect(docs.length).toBe(2);
    expect(docs.some((d) => d.filename.startsWith("Firstline transcript "))).toBe(true);

    const r2 = await sendPatient(data, deps(emr, links), ctx);
    expect(r2.report.items.filter((i) => i.outcome === "created" || i.outcome === "updated")).toEqual([]);
    expect((await emr.listDocuments([...emr.records.values()].find((r) => r.resourceType === "Patient")!.altId, "medical_record")).length).toBe(2);
    expect(emr.all("Procedure").length).toBe(1);
  });

  // execute.ts calls pid() outside the try of surgeryStep / notesStep / medicationStep, so a
  // non-transient lookup failure ends the whole job today. Fix listed for the lead (P3-G report);
  // this turns into a plain test once it lands.
  test.todo("patient id lookup fails: notes and surgery are refused with a reason, the job goes on", async () => {
    const data = patientData();
    data.listItems = [item(data.patient.id, "surgery", "Made-up hernia repair")];
    data.notes = [note(data.patient.id)];
    const emr = new FakeOpenEmr();
    // The patient is linked without OpenEMR's number (e.g. found after an interrupted create).
    const created = await emr.create({
      resourceType: "Patient",
      name: [{ use: "official", family: data.patient.lastName!, given: [data.patient.firstName!] }],
      gender: "female",
      birthDate: "1990-05-15",
    });
    const links = memoryLinkStore(
      [
        {
          resourceType: "Patient",
          localId: data.patient.id,
          externalId: created.id,
          altId: null,
          version: created.lastUpdated,
          lastSyncedAt: new Date(T0.getTime() + 86_400_000),
          owned: true,
          pending: false,
          createdAt: T0,
        },
      ],
      now,
    );
    emr.fail("patientNumericId", () => new RemoteError("not_found", "Patient lookup: not found in OpenEMR", { status: 400 }), 5);
    let outcome: Awaited<ReturnType<typeof sendPatient>> | null = null;
    let thrown: unknown = null;
    try {
      outcome = await sendPatient(data, deps(emr, links), ctx);
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeNull();
    const items = outcome!.report.items.filter((i) => i.kind === "surgery" || i.kind === "note");
    expect(items.map((i) => i.outcome)).toEqual(["refused", "refused"]);
    expect(items[0].reason).toContain("Patient lookup");
    expect(await emr.listDocuments("1", "medical_record")).toEqual([]);
  });
});
