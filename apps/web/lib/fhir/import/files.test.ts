// PDFs and images from OpenEMR as patient files (Q79): type read from the bytes, size limit,
// mapping, planning (dedupe, reasons, report row) and the staged bytes. Made-up data only.
import { describe, expect, test } from "bun:test";
import type { DocumentReference, FhirResource } from "fhir/r4";
import type { ImportContext } from "../jobs/types";
import {
  FILE_REPORT_TYPE,
  IMPORTED_FILE_MAX_BYTES,
  mayBeFile,
  patientFileKey,
  PULL_FILE_STATUS_URL,
  sniffFileType,
  stagedFileKey,
} from "./files";
import { importedRowId, linkKey } from "./ids";
import { mapResource } from "./mapResource";
import { emptyFacts, planImport, writeResourceType, type PlanFacts } from "./plan";

const CTX: ImportContext = {
  serverUrl: "https://firstline.example.org",
  now: () => new Date("2026-12-13T12:00:00Z"),
  sourceSystem: "https://emr.example.org/apis/default/fhir",
};
const JOB = "11111111-2222-4333-8444-555555555555";
const JOB2 = "99999999-2222-4333-8444-555555555555";
const opts = (jobId = JOB) => ({ jobId, sourceSystem: CTX.sourceSystem, mode: "apply" as const });

const PDF = Buffer.from("%PDF-1.7\n% made-up\n");
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const WEBP = Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 ", "latin1");
const GIF = Buffer.from("GIF89a\x01\x00", "latin1");
const HTML = Buffer.from("<html><body>not a pdf</body></html>");
const HEIC = Buffer.from("\x00\x00\x00\x18ftypheic", "latin1");

const patient = { resourceType: "Patient", id: "p-1", name: [{ family: "Zzfiles", given: ["Made"] }] } as FhirResource;
const docWith = (id: string, attachment: Record<string, unknown>, extra: Partial<DocumentReference> = {}): DocumentReference => ({
  resourceType: "DocumentReference",
  id,
  status: "current",
  subject: { reference: "Patient/p-1" },
  date: "2026-11-20T10:00:00+00:00",
  content: [{ attachment }],
  ...extra,
});
const inline = (id: string, bytes: Buffer, contentType?: string) =>
  docWith(id, { ...(contentType ? { contentType } : {}), data: bytes.toString("base64"), title: "made-up.bin" });

describe("type and size", () => {
  test("the bytes decide the type; others are not taken", () => {
    expect(sniffFileType(PDF)).toBe("application/pdf");
    expect(sniffFileType(JPEG)).toBe("image/jpeg");
    expect(sniffFileType(PNG)).toBe("image/png");
    expect(sniffFileType(WEBP)).toBe("image/webp");
    expect(sniffFileType(GIF)).toBe("image/gif");
    expect(sniffFileType(HTML)).toBeNull();
    expect(sniffFileType(HEIC)).toBeNull();
    expect(sniffFileType(new Uint8Array())).toBeNull();
  });
  test("which declared types are worth reading", () => {
    for (const t of ["application/pdf", "image/jpeg", "image/heic", "application/octet-stream", "", null])
      expect(mayBeFile(t)).toBe(true);
    for (const t of ["text/plain", "application/msword", "text/html"]) expect(mayBeFile(t)).toBe(false);
  });
  test("keys: the patient's media folder named after the row; staged next to the upload", () => {
    expect(patientFileKey("prod", "pat", "row", "image/jpeg")).toBe("prod/patient-media/pat/openemr-row.jpg");
    const k = stagedFileKey("prod/data-exchange/uploads/job/pull/import.ndjson.gz", "doc-7");
    expect(k.startsWith("prod/data-exchange/uploads/job/pull/import.ndjson.gz.files/")).toBe(true);
    expect(k).toBe(stagedFileKey("prod/data-exchange/uploads/job/pull/import.ndjson.gz", "doc-7"));
    expect(k).not.toContain("doc-7");
  });
});

describe("mapping", () => {
  test("a PDF declared as a PDF, an image declared as octet-stream, a JPEG without a type → files", () => {
    expect(mapResource(inline("d1", PDF, "application/pdf"), CTX)).toMatchObject({
      kind: "file",
      externalId: "d1",
      patientExternalId: "p-1",
      file: { contentType: "application/pdf", size: PDF.byteLength, date: "2026-11-20T10:00:00.000Z" },
    });
    expect(mapResource(inline("d2", PNG, "application/octet-stream"), CTX)).toMatchObject({ file: { contentType: "image/png" } });
    expect(mapResource(inline("d3", JPEG), CTX)).toMatchObject({ kind: "file", file: { contentType: "image/jpeg" } });
  });
  test("a declared PDF that is really a web page, and a HEIC that wasn't converted: not taken, with the reason", () => {
    const fake = mapResource(inline("d4", HTML, "application/pdf"), CTX);
    expect(fake).toMatchObject({ kind: "file", file: { contentType: null, problem: "file_type" } });
    expect((fake as { file: { data?: string } }).file.data).toBeUndefined();
    // The plan step converts HEIC first (heic.ts); one still here couldn't be.
    expect(mapResource(inline("d5", HEIC, "image/heic"), CTX)).toMatchObject({ file: { problem: "file_heic_not_converted" } });
  });
  test("larger than the limit: kept out, without its bytes", () => {
    const big = Buffer.concat([PDF, Buffer.alloc(IMPORTED_FILE_MAX_BYTES)]);
    const m = mapResource(inline("d6", big, "application/pdf"), CTX) as { file: Record<string, unknown> };
    expect(m.file).toMatchObject({ problem: "file_too_large", size: big.byteLength });
    expect(m.file.data).toBeUndefined();
  });
  test("plain text inline is still a note; text without a type that isn't a file too", () => {
    expect(mapResource(inline("d7", Buffer.from("Made-up note text"), "text/plain"), CTX)).toMatchObject({ kind: "note" });
    expect(mapResource(inline("d8", Buffer.from("Made-up note text")), CTX)).toMatchObject({ kind: "note" });
  });
  test("only a link: why it isn't here (pull status, or not in the file); a word file isn't a file", () => {
    expect(mapResource(docWith("d9", { contentType: "application/pdf", url: "/fhir/Binary/9" }), CTX)).toMatchObject({
      kind: "file",
      file: { problem: "file_not_in_file" },
    });
    const tooLarge = docWith("d10", {
      contentType: "image/jpeg",
      url: "/fhir/Binary/10",
      extension: [{ url: PULL_FILE_STATUS_URL, valueCode: "too_large" }],
    });
    expect(mapResource(tooLarge, CTX)).toMatchObject({ file: { problem: "file_too_large" } });
    const refused = docWith("d11", {
      contentType: "image/jpeg",
      url: "/fhir/Binary/11",
      extension: [{ url: PULL_FILE_STATUS_URL, valueCode: "not_read" }],
    });
    expect(mapResource(refused, CTX)).toMatchObject({ file: { problem: "file_not_read" } });
    expect(mapResource(docWith("d12", { contentType: "application/msword", url: "/fhir/Binary/12" }), CTX)).toMatchObject({
      kind: "skip",
      resourceType: FILE_REPORT_TYPE,
      reason: "file_type",
    });
  });
  test("a removed document is skipped as before", () => {
    expect(mapResource({ ...inline("d13", PDF, "application/pdf"), status: "entered-in-error" }, CTX)).toMatchObject({
      kind: "skip",
      reason: "entered_in_error",
    });
  });
});

describe("planning", () => {
  const bundle = (): FhirResource[] => [
    patient,
    inline("f1", PDF, "application/pdf") as FhirResource,
    inline("f2", JPEG, "image/jpeg") as FhirResource,
    inline("f3", HTML, "application/pdf") as FhirResource,
    docWith("f4", { contentType: "image/png", url: "/fhir/Binary/4", extension: [{ url: PULL_FILE_STATUS_URL, valueCode: "too_large" }] }) as FhirResource,
  ];

  test("files added, skipped with reasons, one report row; nothing names an author", () => {
    const { writes, report } = planImport(bundle(), emptyFacts(), CTX, opts());
    const files = writes.filter((w) => w.op === "create_file");
    expect(files).toHaveLength(2);
    expect(files.every((w) => writeResourceType(w) === FILE_REPORT_TYPE)).toBe(true);
    expect(files[0]).toMatchObject({
      localId: importedRowId(JOB, "DocumentReference", "f1"),
      file: { contentType: "application/pdf", data: PDF.toString("base64") },
    });
    expect(writes.some((w) => w.op === "create_practitioner")).toBe(false);
    const row = report.byType[FILE_REPORT_TYPE];
    expect(row.new).toBe(2);
    expect(Object.fromEntries(row.skipped.map((r) => [r.code, r.count]))).toEqual({ file_type: 1, file_too_large: 1 });
    expect(report.byType.DocumentReference).toBeUndefined();
  });

  test("a second import or pull adds nothing: already here, whatever the file now looks like", () => {
    const first = planImport(bundle(), emptyFacts(), CTX, opts());
    const facts: PlanFacts = emptyFacts();
    facts.links.set(linkKey("Patient", "p-1"), {
      localId: importedRowId(JOB, "Patient", "p-1"),
      createdByJobId: JOB,
      localExists: true,
      editedHere: false,
    });
    for (const w of first.writes)
      if (w.op === "create_file")
        facts.links.set(linkKey("DocumentReference", w.externalId), {
          localId: w.localId,
          createdByJobId: JOB,
          localExists: true,
          editedHere: false,
        });
    // The pull later can't read f2 any more (not handed over): still "already here".
    const again = bundle().map((r) =>
      r.id === "f2" ? (docWith("f2", { contentType: "image/jpeg", url: "/fhir/Binary/2" }) as FhirResource) : r,
    );
    const second = planImport(again, facts, CTX, opts(JOB2));
    expect(second.writes.filter((w) => w.op === "create_file")).toEqual([]);
    expect(second.report.byType[FILE_REPORT_TYPE].matched).toBe(2);
    expect(second.report.byType[FILE_REPORT_TYPE].new).toBe(0);
  });

  test("a file removed here, or one Firstline sent, is never brought back", () => {
    const facts = emptyFacts();
    facts.links.set(linkKey("DocumentReference", "f1"), { localId: "x", createdByJobId: "old", localExists: false, editedHere: false });
    facts.links.set(linkKey("DocumentReference", "f2"), {
      localId: "y",
      createdByJobId: "send",
      localExists: false,
      editedHere: false,
      sentHere: true,
    });
    const { writes, report } = planImport(bundle(), facts, CTX, opts());
    expect(writes.filter((w) => w.op === "create_file")).toEqual([]);
    const reasons = Object.fromEntries(report.byType[FILE_REPORT_TYPE].skipped.map((r) => [r.code, r.count]));
    expect(reasons).toMatchObject({ removed_here: 1, sent_from_firstline: 1 });
  });

  test("a file whose patient isn't imported is skipped; one naming an unknown visit is kept without it", () => {
    const orphan = inline("f9", PDF, "application/pdf");
    orphan.subject = { reference: "Patient/p-unknown" };
    const withVisit = inline("f10", PDF, "application/pdf");
    withVisit.context = { encounter: [{ reference: "Encounter/e-missing" }] };
    const { writes, report } = planImport([patient, orphan, withVisit] as FhirResource[], emptyFacts(), CTX, opts());
    expect(report.byType[FILE_REPORT_TYPE].skipped).toEqual([
      expect.objectContaining({ code: "patient_not_imported", count: 1 }),
    ]);
    expect(writes.find((w) => w.op === "create_file")).toMatchObject({ externalId: "f10", encounterId: null });
  });

  test("a file naming a visit in the same file carries the visit", () => {
    const visit = {
      resourceType: "Encounter",
      id: "e-1",
      status: "finished",
      class: { code: "AMB" },
      subject: { reference: "Patient/p-1" },
      period: { start: "2026-11-20T09:00:00Z" },
    } as FhirResource;
    const doc = inline("f11", JPEG, "image/jpeg");
    doc.context = { encounter: [{ reference: "Encounter/e-1" }] };
    const { writes } = planImport([patient, visit, doc] as FhirResource[], emptyFacts(), CTX, opts());
    const enc = writes.find((w) => w.op === "create_encounter")!;
    expect(writes.find((w) => w.op === "create_file")).toMatchObject({ encounterId: enc.localId });
  });
});
