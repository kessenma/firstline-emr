import { beforeEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { RemoteError } from "../remote/types";
import { FakeOpenEmr } from "./fakeOpenEmr";
import { memoryLinkStore, type MemoryLinkStore } from "./memoryStore";
import { sendPatient, type ExecuteDeps } from "./execute";
import { NOTE_REASONS, sendNotes } from "./notes";
import { buildSendPlan } from "./plan";
import { sendSurgery } from "./surgeries";
import {
  buildFirstlineSummary,
  decideSummary,
  SUMMARY_CLEARED_TEXT,
  SUMMARY_FILE,
  SUMMARY_HASH_PREFIX,
  SUMMARY_KIND,
  SUMMARY_REASONS,
  summaryCopyNumber,
  summaryDocumentText,
  summaryFileName,
  summaryLocalId,
} from "./summary";
import { item, note, patientData } from "./testData";
import type { SendPatientData } from "./plan";

// The "Firstline summary" document (Q17): family history and smoking / alcohol / other drugs in
// one dated text document per patient, a new copy only when the content changed.

const SERVER = "https://firstline.example.org";
const START = new Date("2026-12-13T12:00:00.000Z").getTime();
let clock = START;
const now = () => new Date(clock);
const ctx = { serverUrl: SERVER, now };

function deps(emr: FakeOpenEmr, links: MemoryLinkStore, over: Partial<ExecuteDeps> = {}): ExecuteDeps {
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
    ...over,
  };
}

function chart(): SendPatientData {
  const data = patientData({}, { smokeCount: "10 a day", drinkCount: "None", otherDrugs: null });
  const p = data.patient;
  data.listItems = [
    item(p.id, "family_history", "Made-up type 2 diabetes", {
      relation: "Mother",
      code: "E11.9",
      codeSystem: "http://hl7.org/fhir/sid/icd-10-cm",
      startDate: "2001",
    }),
    item(p.id, "family_history", "Made-up removed item", { status: "entered_in_error" }),
    item(p.id, "problem", "Made-up problem", { startDate: "2020-01-01" }),
  ];
  return data;
}

function pidOf(emr: FakeOpenEmr): string {
  return [...emr.records.values()].find((r) => r.resourceType === "Patient")!.altId;
}
function summaries(emr: FakeOpenEmr) {
  return [...(emr.documents.get(`${pidOf(emr)}|medical_record`) ?? [])].filter((d) => SUMMARY_FILE.test(d.filename));
}
const summaryItem = (r: { report: { items: Array<{ kind: string }> } }) => r.report.items.find((i) => i.kind === SUMMARY_KIND);

describe("summary content", () => {
  test("family history (not removed rows) and the three social-history fields; a stable hash", () => {
    const data = chart();
    const s = buildFirstlineSummary(data.patient, data.listItems);
    expect(s.empty).toBe(false);
    expect(s.familyHistory).toEqual([
      {
        text: "Made-up type 2 diabetes",
        code: "E11.9",
        codeSystem: "http://hl7.org/fhir/sid/icd-10-cm",
        relation: "Mother",
        since: "2001",
        inactive: false,
        note: null,
      },
    ]);
    expect(s.socialHistory).toEqual([
      { label: "Smoking", value: "10 a day" },
      { label: "Alcohol use", value: "None" },
    ]);
    expect(s.hash).toMatch(new RegExp(`^${SUMMARY_HASH_PREFIX}[0-9a-f]{64}$`));
    // Same content, same hash (row order by creation, not by array order).
    expect(buildFirstlineSummary(data.patient, [...data.listItems].reverse()).hash).toBe(s.hash);
    // Any change to the content changes it.
    const edited = data.listItems.map((i) => (i.kind === "family_history" ? { ...i, relation: "Father" } : i));
    expect(buildFirstlineSummary(data.patient, edited).hash).not.toBe(s.hash);
    expect(buildFirstlineSummary({ ...data.patient, otherDrugs: "Made-up" }, data.listItems).hash).not.toBe(s.hash);
    // A change outside the summary (a problem, the name) doesn't.
    const other = data.listItems.map((i) => (i.kind === "problem" ? { ...i, text: "Edited" } : i));
    expect(buildFirstlineSummary({ ...data.patient, firstName: "Other" } as typeof data.patient, other).hash).toBe(s.hash);
  });

  test("nothing to summarise: empty", () => {
    const data = patientData({}, { chiefComplaint: "  " });
    const s = buildFirstlineSummary(data.patient, [item(data.patient.id, "family_history", "x", { status: "entered_in_error" })]);
    expect(s.empty).toBe(true);
    expect(s.chiefComplaint).toBeNull();
  });

  test("the chief complaint (Q17 follow-up): in the content and the hash; absent, the hash is as before", () => {
    const data = chart();
    const without = buildFirstlineSummary(data.patient, data.listItems);
    expect(without.chiefComplaint).toBeNull();
    // A summary sent before the chief complaint was added keeps its hash: no re-send for nothing.
    const old = createHash("sha256")
      .update(JSON.stringify({ familyHistory: without.familyHistory, socialHistory: without.socialHistory }), "utf8")
      .digest("hex");
    expect(without.hash).toBe(SUMMARY_HASH_PREFIX + old);
    const withCc = buildFirstlineSummary({ ...data.patient, chiefComplaint: " Made-up knee pain " }, data.listItems);
    expect(withCc.chiefComplaint).toBe("Made-up knee pain");
    expect(withCc.hash).not.toBe(without.hash);
    expect(buildFirstlineSummary({ ...data.patient, chiefComplaint: "Made-up hip pain" }, data.listItems).hash).not.toBe(withCc.hash);
    // A chief complaint alone is enough for a summary.
    const only = patientData({}, { chiefComplaint: "Made-up cough" });
    const s = buildFirstlineSummary(only.patient, []);
    expect(s.empty).toBe(false);
    expect(summaryDocumentText(s, only.patient, new Date("2026-12-13T10:00:00Z"))).toContain("Chief complaint\nMade-up cough\n");
  });

  test("the file's text: header, what it is, chief complaint, family history, smoking and drinking", () => {
    const data = chart();
    data.patient = { ...data.patient, chiefComplaint: "Made-up knee pain" };
    const text = summaryDocumentText(buildFirstlineSummary(data.patient, data.listItems), data.patient, new Date("2026-12-13T10:00:00Z"));
    expect(text).toBe(
      [
        "Patient: Layla Testperson, record number 000123",
        "Firstline summary",
        "Sent from Firstline on 2026-12-13",
        "",
        "Patient details recorded in Firstline that OpenEMR can't take as records: the chief complaint, family history, and smoking, alcohol and other drug use. A new dated copy is sent whenever this changes; earlier copies stay in OpenEMR.",
        "",
        "Chief complaint",
        "Made-up knee pain",
        "",
        "Family history",
        "- Made-up type 2 diabetes (ICD-10-CM E11.9). Relative: Mother. Since: 2001",
        "",
        "Smoking, alcohol and other drugs",
        "Smoking: 10 a day",
        "Alcohol use: None",
        "",
      ].join("\n"),
    );
    expect(text).not.toContain("removed item");
  });

  test("file names: dated, numbered, recognised", () => {
    const name = summaryFileName(new Date("2026-12-13T23:30:00Z"), 2);
    expect(name).toBe("Firstline summary 2026-12-13 v2.txt");
    expect(summaryCopyNumber(name)).toBe(2);
    expect(summaryCopyNumber("Firstline soap 2026-12-13 abcdef12 v2.txt")).toBeNull();
    expect(() => summaryFileName(new Date(), 0)).toThrow();
  });

  test("the plan: a step for new or changed content, unchanged without a request, nothing when empty", () => {
    const data = chart();
    const id = summaryLocalId(data.patient.id);
    const s = buildFirstlineSummary(data.patient, data.listItems);
    const link = (version: string | null, pending = false) => ({
      resourceType: "DocumentReference",
      localId: id,
      externalId: pending ? `pending:${id}` : "77",
      altId: "Firstline summary 2026-12-12 v1.txt",
      version,
      lastSyncedAt: now(),
      owned: true,
      pending,
      createdAt: now(),
    });
    expect(decideSummary(s, [], id)).toMatchObject({ step: true, link: null });
    expect(decideSummary(s, [link(s.hash)], id)).toEqual({ step: false, report: { kind: "summary", localId: id, outcome: "unchanged" } });
    expect(decideSummary(s, [link("s1:old")], id)).toMatchObject({ step: true });
    expect(decideSummary(s, [link(s.hash, true)], id)).toMatchObject({ step: true });
    const empty = buildFirstlineSummary({ id: data.patient.id }, []);
    expect(decideSummary(empty, [], id)).toEqual({ step: false, report: null });
    expect(decideSummary(empty, [link(s.hash)], id)).toMatchObject({ step: true });
    // A patient with nothing to summarise gets no summary item at all.
    const plain = patientData();
    expect(buildSendPlan(plain, [], ctx).steps.some((st) => st.via === "summary" || (st.via === "report" && st.item.kind === "summary"))).toBe(false);
  });
});

describe("sending the summary", () => {
  beforeEach(() => {
    clock = START;
  });

  test("first send uploads one copy; sending again uploads nothing; a change uploads a second dated copy", async () => {
    const emr = new FakeOpenEmr();
    const links = memoryLinkStore([], now);
    const data = chart();
    const r1 = await sendPatient(data, deps(emr, links), ctx);
    expect(summaryItem(r1)).toEqual({ kind: "summary", localId: summaryLocalId(data.patient.id), outcome: "created" });
    expect(summaries(emr).map((d) => d.filename)).toEqual(["Firstline summary 2026-12-13 v1.txt"]);
    const text = emr.documentText.get(summaries(emr)[0].id)!;
    expect(text).toContain("Made-up type 2 diabetes");
    expect(text).toContain("Smoking: 10 a day");
    const link = links.rows.find((l) => l.localId === summaryLocalId(data.patient.id))!;
    expect(link).toMatchObject({ resourceType: "DocumentReference", externalId: summaries(emr)[0].id, pending: false });
    expect(link.version).toBe(buildFirstlineSummary(data.patient, data.listItems).hash);

    clock += 86_400_000;
    const uploads = emr.count("uploadDocument");
    const r2 = await sendPatient(data, deps(emr, links), ctx);
    expect(summaryItem(r2)).toMatchObject({ outcome: "unchanged" });
    expect(emr.count("uploadDocument")).toBe(uploads);

    data.listItems.push(item(data.patient.id, "family_history", "Made-up asthma", { relation: "Brother" }));
    const r3 = await sendPatient(data, deps(emr, links), ctx);
    expect(summaryItem(r3)).toMatchObject({ outcome: "updated", reason: SUMMARY_REASONS.newCopy });
    expect(summaries(emr).map((d) => d.filename)).toEqual([
      "Firstline summary 2026-12-13 v1.txt",
      "Firstline summary 2026-12-14 v2.txt",
    ]);
    expect(emr.documentText.get(summaries(emr)[1].id)).toContain("Made-up asthma");

    // Cleared since: one more copy that says so; then nothing more.
    data.listItems = data.listItems.filter((i) => i.kind !== "family_history");
    data.patient = { ...data.patient, smokeCount: null, drinkCount: null };
    const r4 = await sendPatient(data, deps(emr, links), ctx);
    expect(summaryItem(r4)).toMatchObject({ outcome: "updated", reason: SUMMARY_REASONS.cleared });
    expect(emr.documentText.get(summaries(emr)[2].id)).toContain(SUMMARY_CLEARED_TEXT);
    const r5 = await sendPatient(data, deps(emr, links), ctx);
    expect(summaryItem(r5)).toMatchObject({ outcome: "unchanged" });
    expect(summaries(emr)).toHaveLength(3);
  });

  test("a changed chief complaint sends a new dated copy; the same one sends nothing", async () => {
    const emr = new FakeOpenEmr();
    const links = memoryLinkStore([], now);
    const data = chart();
    data.patient = { ...data.patient, chiefComplaint: "Made-up knee pain" };
    await sendPatient(data, deps(emr, links), ctx);
    expect(emr.documentText.get(summaries(emr)[0].id)).toContain("Chief complaint\nMade-up knee pain");
    clock += 86_400_000;
    const same = await sendPatient(data, deps(emr, links), ctx);
    expect(summaryItem(same)).toMatchObject({ outcome: "unchanged" });
    data.patient = { ...data.patient, chiefComplaint: "Made-up hip pain" };
    const changed = await sendPatient(data, deps(emr, links), ctx);
    expect(summaryItem(changed)).toMatchObject({ outcome: "updated", reason: SUMMARY_REASONS.newCopy });
    expect(summaries(emr).map((d) => d.filename)).toEqual([
      "Firstline summary 2026-12-13 v1.txt",
      "Firstline summary 2026-12-14 v2.txt",
    ]);
    expect(emr.documentText.get(summaries(emr)[1].id)).toContain("Made-up hip pain");
    // No item of its own: the chief complaint travels in the summary only.
    expect(changed.report.items.some((i) => i.kind === "chief_complaint")).toBe(false);
    expect(JSON.stringify(changed.report)).not.toContain("hip pain");
  });

  test("an upload whose answer was lost: the retry adopts it, no second copy", async () => {
    const emr = new FakeOpenEmr();
    const links = memoryLinkStore([], now);
    const data = chart();
    // The summary upload lands, then the answer is lost on the way back.
    emr.fail("uploadDocument", () => new RemoteError("transient", "Document upload: the connection broke", { status: 500 }), 1, { afterWork: true });
    const r = await sendPatient(data, deps(emr, links), ctx);
    expect(summaryItem(r)).toMatchObject({ outcome: "created", reason: SUMMARY_REASONS.recovered });
    expect(summaries(emr)).toHaveLength(1);
    expect(links.rows.find((l) => l.localId === summaryLocalId(data.patient.id))).toMatchObject({ pending: false, externalId: summaries(emr)[0].id });
  });

  test("a crash right after the upload: the next send adopts it; changed since, it sends one newer copy", async () => {
    const emr = new FakeOpenEmr();
    const links = memoryLinkStore([], now);
    const data = chart();
    const upload = emr.uploadDocument.bind(emr);
    let crash = true;
    emr.uploadDocument = async (pid, category, fileName, body) => {
      await upload(pid, category, fileName, body);
      if (crash) {
        crash = false;
        throw new Error("process died");
      }
    };
    await expect(sendPatient(data, deps(emr, links), ctx)).rejects.toThrow("process died");
    expect(links.rows.find((l) => l.localId === summaryLocalId(data.patient.id))).toMatchObject({ pending: true });
    const r = await sendPatient(data, deps(emr, links), ctx);
    expect(summaryItem(r)).toMatchObject({ outcome: "created", reason: SUMMARY_REASONS.recovered });
    expect(summaries(emr)).toHaveLength(1);

    // Again, but the content changes between the crash and the next send.
    crash = true;
    data.patient = { ...data.patient, drinkCount: "Made-up: weekends" };
    await expect(sendPatient(data, deps(emr, links), ctx)).rejects.toThrow("process died");
    data.patient = { ...data.patient, drinkCount: "Made-up: never" };
    const r2 = await sendPatient(data, deps(emr, links), ctx);
    expect(summaryItem(r2)).toMatchObject({ outcome: "updated", reason: SUMMARY_REASONS.newCopy });
    expect(summaries(emr).map((d) => d.filename)).toEqual([
      "Firstline summary 2026-12-13 v1.txt",
      "Firstline summary 2026-12-13 v2.txt",
      "Firstline summary 2026-12-13 v3.txt",
    ]);
    expect(emr.documentText.get(summaries(emr)[2].id)).toContain("Made-up: never");
    const r3 = await sendPatient(data, deps(emr, links), ctx);
    expect(summaryItem(r3)).toMatchObject({ outcome: "unchanged" });
  });

  test("a refused upload: not sent with the reason, the earlier link kept", async () => {
    const emr = new FakeOpenEmr();
    const links = memoryLinkStore([], now);
    const data = chart();
    await sendPatient(data, deps(emr, links), ctx);
    const kept = { ...links.rows.find((l) => l.localId === summaryLocalId(data.patient.id))! };
    data.patient = { ...data.patient, otherDrugs: "Made-up" };
    emr.fail("uploadDocument", () => new RemoteError("validation", "Document upload refused (404): OpenEMR didn't accept the file", { status: 404 }));
    const r = await sendPatient(data, deps(emr, links), ctx);
    expect(summaryItem(r)).toMatchObject({ outcome: "not_sent", reason: NOTE_REASONS.refused("Document upload refused (404): OpenEMR didn't accept the file") });
    const now2 = links.rows.find((l) => l.localId === summaryLocalId(data.patient.id))!;
    expect({ ...now2, lastSyncedAt: null }).toEqual({ ...kept, lastSyncedAt: null });
    expect(JSON.stringify(r.report)).not.toContain("Made-up type 2");
  });

  test("the notes found the category missing: the summary isn't uploaded into nowhere", async () => {
    const emr = new FakeOpenEmr();
    const links = memoryLinkStore([], now);
    const data = chart();
    data.notes = [note(data.patient.id)];
    // A category that doesn't exist: uploads answer true but file nothing (V13).
    const upload = emr.uploadDocument.bind(emr);
    emr.uploadDocument = async (pid, category, fileName, body) => {
      await upload(pid, "nowhere", fileName, body);
    };
    const r = await sendPatient(data, deps(emr, links, { documentCategory: "Lab Results" }), ctx);
    const noteItem = r.report.items.find((i) => i.kind === "note")!;
    expect(noteItem).toMatchObject({ outcome: "not_sent", reason: NOTE_REASONS.categoryMissing("lab_results") });
    expect(summaryItem(r)).toMatchObject({ outcome: "not_sent", reason: NOTE_REASONS.categoryMissing("lab_results") });
    expect(emr.count("uploadDocument")).toBe(1); // the note's only
    expect(links.rows.some((l) => l.localId === summaryLocalId(data.patient.id))).toBe(false);
  });
});
