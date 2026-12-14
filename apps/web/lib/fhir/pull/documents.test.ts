// The pull's documents stage (Phase 4, P4-C; Q79): url-only text documents, PDFs and images from
// OpenEMR get their file read and put inline for the import; Firstline's own files don't, nor do
// files Firstline already has.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FhirJob } from "@/db/schema/dataExchange";
import type { StepContext, StepFunction } from "../jobs/types";
import { folderImportStore, type ImportObjectStore } from "../import/store";
import { RemoteError } from "../remote/types";
import { PULL_FILE_STATUS_URL } from "../import/files";
import { documentToRead, makePullStep, MAX_DOCUMENT_BYTES, needsDocumentText } from "./step";
import { FAKE_BASE, FakeExportServer, fakePullJob, memoryPullStore, stepUntilParked, type MemoryPullStore } from "./testSupport";

let t = 0;
const now = () => new Date(t);
const sleep = async (ms: number) => {
  t += Math.max(0, ms);
};
let dir: string;
let objects: ImportObjectStore;
let store: MemoryPullStore;
let planned: string[];

const PATIENT = "a1b2c3d4-0000-4000-8000-00000000aaaa";
const doc = (id: string, title: string, contentType: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    resourceType: "DocumentReference",
    id,
    meta: { lastUpdated: "2026-12-10T10:00:00Z" },
    status: "current",
    subject: { reference: `Patient/${PATIENT}` },
    content: [{ attachment: { contentType, url: `${FAKE_BASE}/Binary/doc-${id}`, title } }],
    ...extra,
  });

const FILES = {
  Patient: [JSON.stringify({ resourceType: "Patient", id: PATIENT, name: [{ family: "Madeup", given: ["Test"] }] })],
  DocumentReference: [
    doc("d1", "Made-up referral letter.txt", "text/plain"),
    doc("d2", "Firstline soap 2026-11-02 a1b2c3d4 v1.txt", "text/plain"),
    doc("d3", "Made-up scan.pdf", "application/pdf"),
    JSON.stringify({
      resourceType: "DocumentReference",
      id: "d4",
      category: [{ coding: [{ code: "clinical-note" }] }],
      subject: { reference: `Patient/${PATIENT}` },
      content: [{ attachment: { contentType: "text/plain", data: Buffer.from("Made-up clinical note").toString("base64") } }],
    }),
    doc("d5", "Made-up huge letter.txt", "text/plain"),
    doc("d6", "Made-up photo.jpg", "image/jpeg"),
    doc("d7", "Made-up big scan.pdf", "application/pdf"),
    doc("d8", "Made-up form.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
  ],
};

const PDF = new TextEncoder().encode("%PDF-1.4\n% made-up\n");
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);

class DocServer extends FakeExportServer {
  readonly reads: string[] = [];
  fail: RemoteError | null = null;
  async readBinary(url: string, maxBytes: number) {
    this.reads.push(url);
    if (this.fail) {
      const f = this.fail;
      this.fail = null;
      throw f;
    }
    if (url.endsWith("doc-d5")) return { contentType: "text/plain", bytes: new Uint8Array(), tooLarge: maxBytes < 10_000_000 };
    if (url.endsWith("doc-d3")) return { contentType: "application/pdf", bytes: PDF, tooLarge: false };
    if (url.endsWith("doc-d6")) return { contentType: "image/jpeg", bytes: JPEG, tooLarge: false };
    if (url.endsWith("doc-d7")) return { contentType: "application/pdf", bytes: new Uint8Array(), tooLarge: true };
    return { contentType: "text/plain;charset=utf-8", bytes: new TextEncoder().encode("Made-up letter text, UTF-8: Привіт"), tooLarge: false };
  }
}

function ctx(budgetMs = 8_000): StepContext {
  return { budgetMs, now, serverUrl: "https://firstline.test.example" };
}

function stepWith(emr: FakeExportServer): StepFunction {
  return makePullStep({
    store,
    client: () => emr,
    objects,
    sleep,
    plan: async (job: FhirJob) => {
      planned = gunzipSync(readFileSync(join(dir, job.fileKey!))).toString("utf8").split("\n").filter(Boolean);
      return { cursor: { stage: "planned" }, done: false, counts: {}, nextStatus: "awaiting_confirmation", report: { byType: {} } };
    },
  }) as unknown as StepFunction;
}

beforeEach(() => {
  t = Date.parse("2026-12-13T10:00:00Z");
  dir = mkdtempSync(join(tmpdir(), "pull-docs-test-"));
  objects = folderImportStore(dir);
  store = memoryPullStore();
  planned = [];
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("pull: plain-text documents", () => {
  test("which documents get their file read", () => {
    const lines = FILES.DocumentReference.map((l) => JSON.parse(l));
    expect(lines.map(needsDocumentText)).toEqual([true, false, false, false, true, false, false, false]);
    expect(lines.map(documentToRead)).toEqual(["text", null, "file", null, "text", "file", "file", null]);
  });

  test("url-only text, PDFs and images get their file inline; Firstline's own files and inline notes are left alone", async () => {
    const emr = new DocServer({ clock: now, files: FILES, medicines: {} });
    const { job } = await stepUntilParked(stepWith(emr), fakePullJob(), ctx());
    expect(job.status).toBe("awaiting_confirmation");
    expect(emr.reads.sort()).toEqual(["d1", "d3", "d5", "d6", "d7"].map((d) => `${FAKE_BASE}/Binary/doc-${d}`));
    const docs = planned.map((l) => JSON.parse(l)).filter((r) => r.resourceType === "DocumentReference");
    expect(docs.map((d) => d.id).sort()).toEqual(["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8"]);
    const att = (id: string) => docs.find((d) => d.id === id).content[0].attachment;
    expect(Buffer.from(att("d1").data, "base64").toString("utf8")).toBe("Made-up letter text, UTF-8: Привіт");
    expect(att("d1").url).toBeTruthy();
    expect(new Uint8Array(Buffer.from(att("d3").data, "base64"))).toEqual(PDF);
    expect(att("d3").size).toBe(PDF.byteLength);
    expect(new Uint8Array(Buffer.from(att("d6").data, "base64"))).toEqual(JPEG);
    // Too large: the link stays, with a status the import reports.
    expect(att("d7").data).toBeUndefined();
    expect(att("d7").extension).toEqual([{ url: PULL_FILE_STATUS_URL, valueCode: "too_large" }]);
    for (const id of ["d2", "d5", "d8"]) expect(att(id).data).toBeUndefined();
    expect((job.report as { notes?: string[] }).notes?.some((n) => n.includes("plain-text documents couldn't be read"))).toBe(true);
    expect(MAX_DOCUMENT_BYTES).toBeGreaterThan(0);
  });

  test("a file Firstline already has isn't read again; a refused one keeps its link, marked", async () => {
    store.linked = ["d3"];
    const emr = new DocServer({ clock: now, files: FILES, medicines: {} });
    const reads: string[] = [];
    const real = emr.readBinary.bind(emr);
    emr.readBinary = async (url: string, max: number) => {
      reads.push(url);
      if (url.endsWith("doc-d6")) throw new RemoteError("not_found", "document file: not found (404)", { status: 404 });
      return real(url, max);
    };
    await stepUntilParked(stepWith(emr), fakePullJob(), ctx());
    expect(reads.some((u) => u.endsWith("doc-d3"))).toBe(false);
    const docs = planned.map((l) => JSON.parse(l)).filter((r) => r.resourceType === "DocumentReference");
    const att = (id: string) => docs.find((d) => d.id === id).content[0].attachment;
    expect(att("d3").data).toBeUndefined();
    expect(att("d6").extension).toEqual([{ url: PULL_FILE_STATUS_URL, valueCode: "not_read" }]);
  });

  test("a transient failure reading a file retries it on the next step, without losing or repeating lines", async () => {
    const emr = new DocServer({ clock: now, files: FILES, medicines: {} });
    emr.fail = new RemoteError("transient", "document file: server error (503)", { status: 503 });
    const { job } = await stepUntilParked(stepWith(emr), fakePullJob(), ctx());
    expect(job.status).toBe("awaiting_confirmation");
    const docs = planned.map((l) => JSON.parse(l)).filter((r) => r.resourceType === "DocumentReference");
    expect(docs.map((d) => d.id).sort()).toEqual(["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8"]);
    expect(docs.find((d) => d.id === "d1").content[0].attachment.data).toBeTruthy();
    expect(docs.find((d) => d.id === "d6").content[0].attachment.data).toBeTruthy();
  });

  test("a client that can't read files leaves the export as it is", async () => {
    const emr = new FakeExportServer({ clock: now, files: FILES, medicines: {} });
    await stepUntilParked(stepWith(emr), fakePullJob(), ctx());
    const docs = planned.map((l) => JSON.parse(l)).filter((r) => r.resourceType === "DocumentReference");
    expect(docs).toHaveLength(8);
    expect(docs.filter((d) => d.content[0].attachment.data)).toHaveLength(1);
  });
});
