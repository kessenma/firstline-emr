import { describe, expect, test } from "bun:test";
import { RemoteError, type CreateResult, type OpenEmrApi, type UpdateResult } from "../remote/types";
import { TRANSCRIPT_NOTICE, noteFileName } from "../notes/renderText";
import { memoryLinkStore, type MemoryLinkStore } from "./memoryStore";
import { NOTE_REASONS, documentCategoryPath, noteDocumentText, sendNotes } from "./notes";
import { note, patientRow, T0 } from "./testData";
import type { ExternalLink, SendNotesArgs } from "./types";

// OpenEMR's documents as 8.6.0 behaves (V13, V14; P3-G on the test server): an upload answers
// `true` without an id; a missing category also answers `true` but files nothing; a refused type
// answers 404; an empty category lists as [].
class DocsApi implements OpenEmrApi {
  readonly categories = new Set(["medical_record"]);
  readonly docs = new Map<string, Array<{ id: string; filename: string; docdate: string | null; text: string }>>();
  readonly uploads: Array<{ pid: string; category: string; fileName: string; mimeType: string; text: string }> = [];
  refuseType = false;
  failNextUpload: RemoteError | null = null;
  /** Upload lands, then the answer is lost. */
  loseNextAnswer = false;
  lists = 0;
  private next = 100;

  async patientNumericId(): Promise<string> {
    return "11";
  }
  async uploadDocument(pid: string, category: string, fileName: string, body: Uint8Array, mimeType: string): Promise<void> {
    if (this.failNextUpload) {
      const e = this.failNextUpload;
      this.failNextUpload = null;
      throw e;
    }
    if (this.refuseType) throw new RemoteError("validation", "Document upload refused (404): OpenEMR didn't accept the file", { status: 404 });
    const text = new TextDecoder("utf-8", { fatal: true }).decode(body);
    this.uploads.push({ pid, category, fileName, mimeType, text });
    if (this.categories.has(category)) {
      const list = this.docs.get(`${pid}|${category}`) ?? [];
      list.push({ id: String(this.next++), filename: fileName, docdate: "2026-12-13", text });
      this.docs.set(`${pid}|${category}`, list);
    }
    if (this.loseNextAnswer) {
      this.loseNextAnswer = false;
      throw new RemoteError("transient", "Document upload: the connection broke");
    }
  }
  async listDocuments(pid: string, category: string) {
    this.lists++;
    return (this.docs.get(`${pid}|${category}`) ?? []).map(({ id, filename, docdate }) => ({ id, filename, docdate }));
  }
  seed(pid: string, category: string, filename: string) {
    const list = this.docs.get(`${pid}|${category}`) ?? [];
    list.push({ id: String(this.next++), filename, docdate: null, text: "made-up" });
    this.docs.set(`${pid}|${category}`, list);
  }
  async createSurgery(): Promise<CreateResult> {
    throw new Error("unused");
  }
  async updateSurgery(): Promise<UpdateResult> {
    throw new Error("unused");
  }
  async createMedication(): Promise<CreateResult> {
    throw new Error("unused");
  }
  async updateMedication(): Promise<UpdateResult> {
    throw new Error("unused");
  }
}

const patient = patientRow({ firstName: "Layla", lastName: "Zzp3g Testperson", mrn: 123 });

function chartNotes() {
  const soap = note(patient.id, {
    content: { subjective: "Made-up cough for three days", objective: "Made-up exam", assessment: "", plan: "Made-up plan" },
  });
  const arabic = note(patient.id, {
    noteType: "blank",
    date: new Date("2026-12-02T08:30:00.000Z"),
    content: { noteField: "المريض يشكو من صداع منذ يومين. نص تجريبي." },
  });
  const triage = note(patient.id, { noteType: "triage", content: { triageDetails: "Made-up triage details" } });
  const call = note(patient.id, {
    noteType: "patient_call",
    content: {
      callStartedAt: "2026-12-03T10:00:00.000Z",
      durationSeconds: 95,
      mode: "post_call",
      segments: [
        { speaker: "doctor", text: "Made-up question", startMs: 0 },
        { speaker: "patient", text: "Made-up answer", startMs: 4000 },
      ],
    },
  });
  const draft = note(patient.id, { draft: true });
  return { soap, arabic, triage, call, draft, all: [soap, arabic, triage, call, draft] };
}

function setup(initial: ExternalLink[] = []) {
  const api = new DocsApi();
  const links = memoryLinkStore(initial);
  const args = (notes: SendNotesArgs["notes"], over: Partial<SendNotesArgs> = {}): SendNotesArgs => ({
    api,
    links,
    patient: { id: patient.id, firstName: patient.firstName ?? null, lastName: patient.lastName ?? null, mrn: patient.mrn ?? null },
    pid: "11",
    patientExternalId: "a3735630-4dc9-4cb8-acb4-21ca9cdae616",
    notes,
    category: "medical_record",
    jobId: "00000000-0000-4000-8000-000000000001",
    now: () => new Date("2026-12-13T12:00:00.000Z"),
    ...over,
  });
  return { api, links, args };
}

const docLinks = (links: MemoryLinkStore) => links.rows.filter((r) => r.resourceType === "DocumentReference");

describe("sending notes as documents", () => {
  test("first send uploads every finished note once, drafts never, and links each", async () => {
    const { api, links, args } = setup();
    const n = chartNotes();
    const r = await sendNotes(args(n.all));
    expect(r.map((i) => `${i.kind}:${i.outcome}`)).toEqual(["note:created", "note:created", "note:created", "note:created"]);
    expect(r.some((i) => i.localId === n.draft.id)).toBe(false);
    expect(api.uploads.map((u) => u.fileName)).toEqual([
      noteFileName(n.soap, 1),
      noteFileName(n.arabic, 1),
      noteFileName(n.triage, 1),
      noteFileName(n.call, 1),
    ]);
    expect(api.uploads.every((u) => u.pid === "11" && u.category === "medical_record" && u.mimeType === "text/plain")).toBe(true);
    // File names carry no patient name; the text's header does.
    for (const u of api.uploads) {
      expect(u.fileName).not.toContain("Layla");
      expect(u.fileName).not.toContain("Zzp3g");
      expect(u.fileName).toMatch(/^Firstline (soap|note|triage|transcript) \d{4}-\d{2}-\d{2} [0-9a-f]{8} v1\.txt$/);
    }
    expect(api.uploads[0].text.split("\n")[0]).toBe("Patient: Layla Zzp3g Testperson, record number 000123");
    expect(api.uploads[0].text).toContain("Sent from Firstline on 2026-12-13");
    // Arabic goes as UTF-8 and comes back the same.
    expect(api.uploads[1].text).toContain("المريض يشكو من صداع منذ يومين. نص تجريبي.");
    // Links: note id → document id, file name, version 1, synced as of the note's updated_at.
    const l = docLinks(links);
    expect(l.length).toBe(4);
    const soapLink = l.find((x) => x.localId === n.soap.id)!;
    expect(soapLink.altId).toBe(noteFileName(n.soap, 1));
    expect(soapLink.version).toBe("1");
    expect(soapLink.externalId).toMatch(/^\d+$/);
    expect(soapLink.lastSyncedAt?.getTime()).toBe(T0.getTime());
  });

  test("a call transcript is labelled in the file name and on the first line", async () => {
    const { api, args } = setup();
    const n = chartNotes();
    await sendNotes(args([n.call]));
    const u = api.uploads[0];
    expect(u.fileName).toContain("Firstline transcript ");
    const lines = u.text.split("\n");
    expect(lines[0]).toBe(TRANSCRIPT_NOTICE);
    expect(lines[1]).toContain("Patient: ");
    expect(u.text.split(TRANSCRIPT_NOTICE).length).toBe(2); // once
  });

  test("sending again uploads nothing; an edited note goes once as v2, the rest stay", async () => {
    const { api, links, args } = setup();
    const n = chartNotes();
    await sendNotes(args(n.all));
    const listsBefore = api.lists;
    const again = await sendNotes(args(n.all));
    expect(again.map((i) => i.outcome)).toEqual(["unchanged", "unchanged", "unchanged", "unchanged"]);
    expect(api.uploads.length).toBe(4);
    expect(api.lists).toBe(listsBefore); // nothing to do: no request at all

    const edited = { ...n.arabic, content: { noteField: "نص معدل. تجريبي." }, updatedAt: new Date(T0.getTime() + 60_000) };
    const third = await sendNotes(args([n.soap, edited, n.triage, n.call]));
    expect(third.map((i) => i.outcome)).toEqual(["unchanged", "updated", "unchanged", "unchanged"]);
    expect(third[1].reason).toBe(NOTE_REASONS.newVersion(2));
    expect(api.uploads.length).toBe(5);
    expect(api.uploads[4].fileName).toBe(noteFileName(n.arabic, 2));
    expect(api.uploads[4].text).toContain("نص معدل. تجريبي.");
    const l = docLinks(links).find((x) => x.localId === n.arabic.id)!;
    expect(l.version).toBe("2");
    expect(l.altId).toBe(noteFileName(n.arabic, 2));

    // And once more: still nothing new.
    await sendNotes(args([n.soap, edited, n.triage, n.call]));
    expect(api.uploads.length).toBe(5);
  });

  test("a file already present (no link) is linked, not uploaded again", async () => {
    const { api, links, args } = setup();
    const n = chartNotes();
    api.seed("11", "medical_record", noteFileName(n.soap, 1));
    const r = await sendNotes(args([n.soap, n.triage]));
    expect(r.map((i) => i.outcome)).toEqual(["unchanged", "created"]);
    expect(r[0].reason).toBe(NOTE_REASONS.alreadyThere);
    expect(api.uploads.map((u) => u.fileName)).toEqual([noteFileName(n.triage, 1)]);
    expect(docLinks(links).find((x) => x.localId === n.soap.id)?.version).toBe("1");
  });

  test("links lost but v1 and v2 listed: the newest is adopted, nothing re-sent", async () => {
    const { api, links, args } = setup();
    const n = chartNotes();
    api.seed("11", "medical_record", noteFileName(n.soap, 1));
    api.seed("11", "medical_record", noteFileName(n.soap, 2));
    const r = await sendNotes(args([n.soap]));
    expect(r[0].outcome).toBe("unchanged");
    expect(api.uploads.length).toBe(0);
    expect(docLinks(links)[0].version).toBe("2");
  });

  test("an upload whose answer was lost is found by name on the retry, not sent twice", async () => {
    const { api, args } = setup();
    const n = chartNotes();
    api.loseNextAnswer = true;
    const err = await sendNotes(args([n.soap, n.triage])).catch((e) => e);
    expect(err).toBeInstanceOf(RemoteError);
    expect((err as RemoteError).kind).toBe("transient");
    const r = await sendNotes(args([n.soap, n.triage]));
    expect(r.map((i) => i.outcome)).toEqual(["unchanged", "created"]);
    expect(api.uploads.map((u) => u.fileName)).toEqual([noteFileName(n.soap, 1), noteFileName(n.triage, 1)]);
  });

  test("a refused file type: every note of the run is not sent with one reason, one attempt", async () => {
    const { api, links, args } = setup();
    api.refuseType = true;
    const n = chartNotes();
    let attempts = 0;
    const counting = Object.assign(Object.create(Object.getPrototypeOf(api)), api) as DocsApi;
    counting.uploadDocument = async (...a: Parameters<DocsApi["uploadDocument"]>) => {
      attempts++;
      return api.uploadDocument(...a);
    };
    const r = await sendNotes(args(n.all, { api: counting }));
    expect(attempts).toBe(1);
    expect(r.map((i) => i.outcome)).toEqual(["not_sent", "not_sent", "not_sent", "not_sent"]);
    expect(new Set(r.map((i) => i.reason)).size).toBe(1);
    expect(r[0].reason).toContain("didn't accept the file");
    expect(docLinks(links).length).toBe(0);
  });

  test("a missing category (upload answers true, files nothing): every note not sent, one attempt", async () => {
    const { api, links, args } = setup();
    const n = chartNotes();
    const r = await sendNotes(args(n.all, { category: "Lab Report" }));
    expect(api.uploads.length).toBe(1);
    expect(api.uploads[0].category).toBe("lab_report");
    expect(r.map((i) => i.outcome)).toEqual(["not_sent", "not_sent", "not_sent", "not_sent"]);
    expect(r.every((i) => i.reason === NOTE_REASONS.categoryMissing("lab_report"))).toBe(true);
    expect(docLinks(links).length).toBe(0);
  });

  test("auth errors propagate (the step stops the job); notes that went stay linked", async () => {
    const { api, links, args } = setup();
    const n = chartNotes();
    await sendNotes(args([n.soap]));
    api.failNextUpload = new RemoteError("auth", "Document upload: the sign-in was refused (401)");
    const err = await sendNotes(args([n.soap, n.triage])).catch((e) => e);
    expect((err as RemoteError).kind).toBe("auth");
    expect(docLinks(links).length).toBe(1);
  });

  test("a note linked by an import (not owned) is left alone", async () => {
    const n = chartNotes();
    const { api, args } = setup([
      {
        resourceType: "DocumentReference",
        localId: n.soap.id,
        externalId: "9",
        altId: null,
        version: null,
        lastSyncedAt: null,
        owned: false,
        pending: false,
        createdAt: T0,
      },
    ]);
    const r = await sendNotes(args([n.soap]));
    expect(r[0]).toEqual({ kind: "note", localId: n.soap.id, outcome: "unchanged", reason: NOTE_REASONS.fromOpenEmr });
    expect(api.uploads.length).toBe(0);
  });

  test("category path and document text helpers", () => {
    expect(documentCategoryPath("Medical Record")).toBe("medical_record");
    expect(documentCategoryPath(" medical_record ")).toBe("medical_record");
    expect(documentCategoryPath(null)).toBe("medical_record");
    expect(documentCategoryPath("Categories/Lab Report")).toBe("categories/lab_report");
    const n = chartNotes();
    const text = noteDocumentText(n.soap, { id: patient.id, firstName: null, lastName: null, mrn: null }, new Date("2026-12-13T00:00:00Z"));
    expect(text.split("\n")[0]).toBe("SOAP note");
  });
});
