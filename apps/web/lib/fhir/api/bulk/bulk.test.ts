// Pure parts of the bulk export (Phase 7, P7-C): kick-off checks, gzip negotiation, progress
// text, the per-step filter, and the storage helpers (memory storage; no object store needed).
import { describe, expect, test } from "bun:test";
import { checkKickoff, exportTypesFor, preferRespondAsync, SYSTEM_EXPORT_TYPES } from "./params";
import { acceptsGzip, progressText } from "./handlers";
import { filterForJob } from "./step";
import { forExportStep, jobPrefix, memoryBulkStorage, readLines } from "./storage";
import { PATIENT_RESOURCE_TYPES } from "../types";

const ASYNC = "respond-async";
const all = [...SYSTEM_EXPORT_TYPES];

function kick(query: string, opts: { prefer?: string | null; readable?: string[]; level?: "system" | "patient" | "group" } = {}) {
  return checkKickoff({
    level: opts.level ?? "system",
    search: new URLSearchParams(query),
    prefer: opts.prefer === undefined ? ASYNC : opts.prefer,
    readable: opts.readable ?? all,
  });
}

describe("checkKickoff", () => {
  test("needs Prefer: respond-async", () => {
    expect(kick("", { prefer: null })).toMatchObject({ ok: false, code: "bad_request" });
    expect(kick("", { prefer: "handling=lenient" })).toMatchObject({ ok: false, code: "bad_request" });
    expect(preferRespondAsync("respond-async, handling=lenient")).toBe(true);
  });

  test("no _type: every type of the level the client may read, in a fixed order", () => {
    const r = kick("");
    expect(r.ok && r.types).toEqual(all);
    expect(all).not.toContain("Group");
    const p = kick("", { level: "patient" });
    expect(p.ok && p.types).toEqual([...PATIENT_RESOURCE_TYPES]);
    expect(exportTypesFor("group")).toEqual(PATIENT_RESOURCE_TYPES);
  });

  test("_outputFormat: the three NDJSON spellings, nothing else", () => {
    for (const f of ["application/fhir+ndjson", "application/ndjson", "ndjson"]) {
      expect(kick(`_outputFormat=${encodeURIComponent(f)}`).ok).toBe(true);
    }
    expect(kick("_outputFormat=application/fhir%2Bjson")).toMatchObject({ ok: false, code: "unsupported" });
  });

  test("_since and _until must be instants, one each, in order", () => {
    const ok = kick("_since=2026-12-01T00:00:00Z&_until=2026-12-02T00:00:00%2B02:00");
    expect(ok.ok && ok.since?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(ok.ok && ok.until?.toISOString()).toBe("2026-12-01T22:00:00.000Z");
    expect(kick("_since=2026-12-01")).toMatchObject({ ok: false, code: "bad_request" });
    expect(kick("_since=2026-12-01T00:00:00Z&_since=2026-12-02T00:00:00Z")).toMatchObject({ ok: false });
    expect(kick("_since=2026-12-02T00:00:00Z&_until=2026-12-01T00:00:00Z")).toMatchObject({ ok: false });
  });

  test("_type: comma lists and repeats; unknown or Group refused unless lenient", () => {
    const r = kick("_type=Observation,Patient&_type=Patient");
    expect(r.ok && r.types).toEqual(["Patient", "Observation"]);
    expect(kick("_type=Group")).toMatchObject({ ok: false, code: "unsupported" });
    expect(kick("_type=Immunization")).toMatchObject({ ok: false, code: "unsupported" });
    expect(kick("_type=Location", { level: "patient" })).toMatchObject({ ok: false, code: "unsupported" });
    const lenient = kick("_type=Patient,Immunization", { prefer: "respond-async, handling=lenient" });
    expect(lenient.ok && lenient.types).toEqual(["Patient"]);
    expect(lenient.ok && lenient.notes.join(" ")).toContain("_type=Immunization");
  });

  test("types the client may not read are left out with a note; none left is 403", () => {
    const r = kick("_type=Patient,Practitioner", { readable: ["Patient"] });
    expect(r.ok && r.types).toEqual(["Patient"]);
    expect(r.ok && r.notes[0]).toContain("Practitioner");
    expect(kick("_type=Practitioner", { readable: ["Patient"] })).toMatchObject({ ok: false, code: "forbidden" });
    expect(kick("", { readable: [] })).toMatchObject({ ok: false, code: "forbidden" });
    // Not asked for: no note.
    const quiet = kick("", { readable: ["Patient"] });
    expect(quiet.ok && quiet.notes).toEqual([]);
  });

  test("other parameters: 400 naming them, or ignored with a note when lenient", () => {
    for (const p of ["patient=Patient/1", "_typeFilter=x", "_elements=id", "includeAssociatedData=x", "organizeOutputBy=Patient", "foo=1"]) {
      expect(kick(p)).toMatchObject({ ok: false, code: "unsupported" });
    }
    const bad = kick("foo=1");
    expect(!bad.ok && bad.detail).toBe("Parameter: foo.");
    // Names that could carry anything are not echoed.
    const odd = kick(`${encodeURIComponent("<b>x</b>")}=1`);
    expect(!odd.ok && odd.detail).toBe("Parameter: a parameter.");
    const lenient = kick("foo=1&_elements=id", { prefer: "respond-async, handling=lenient" });
    expect(lenient.ok && lenient.notes).toEqual(["Ignored (not supported here): foo, _elements."]);
  });
});

describe("acceptsGzip and progressText", () => {
  test("gzip when listed (or *) with a non-zero q", () => {
    expect(acceptsGzip("gzip, deflate, br")).toBe(true);
    expect(acceptsGzip("br;q=1.0, gzip;q=0.5")).toBe(true);
    expect(acceptsGzip("gzip;q=0")).toBe(false);
    expect(acceptsGzip("*")).toBe(true);
    expect(acceptsGzip("identity")).toBe(false);
    expect(acceptsGzip(null)).toBe(false);
  });

  test("progress is short and content-free", () => {
    expect(progressText({ status: "queued", counts: null })).toBe("Queued");
    const text = progressText({ status: "running", counts: { Patient: 12, Observation: 30, deleted: 4 } });
    expect(text).toBe("Running: 42 resources written");
    expect(text.length).toBeLessThan(100);
  });
});

describe("filterForJob", () => {
  const base = { transactionTime: "2026-12-10T00:00:00.000Z" };
  const a = "11111111-1111-4111-8111-111111111111";
  const b = "22222222-2222-4222-8222-222222222222";

  test("system and Patient level follow the client's scope now", () => {
    expect(filterForJob({ ...base, level: "system" }, { patientScope: "all", missionIds: [] })).toEqual({
      missionIds: null,
      until: new Date(base.transactionTime),
    });
    expect(filterForJob({ ...base, level: "patient", since: "2026-12-01T00:00:00.000Z" }, { patientScope: "missions", missionIds: [a] })).toEqual({
      missionIds: [a],
      since: new Date("2026-12-01T00:00:00.000Z"),
      until: new Date(base.transactionTime),
    });
  });

  test("Group level: that mission while it is in scope, else nothing", () => {
    expect(filterForJob({ ...base, level: "group", group: a }, { patientScope: "all", missionIds: [] }).missionIds).toEqual([a]);
    expect(filterForJob({ ...base, level: "group", group: a }, { patientScope: "missions", missionIds: [a, b] }).missionIds).toEqual([a]);
    expect(filterForJob({ ...base, level: "group", group: a }, { patientScope: "missions", missionIds: [b] }).missionIds).toEqual([]);
  });

  test("_until earlier than transactionTime is kept", () => {
    const f = filterForJob({ ...base, level: "system", until: "2026-12-05T00:00:00.000Z" }, { patientScope: "all", missionIds: [] });
    expect(f.until?.toISOString()).toBe("2026-12-05T00:00:00.000Z");
  });
});

describe("bulk storage helpers", () => {
  test("the export-all step's writes land under the API export folder", async () => {
    const mem = memoryBulkStorage("test");
    const job = "0f0e0d0c-0b0a-4909-8807-060504030201";
    const key = await forExportStep(mem).put(`fhir-export/${job}`, "Patient.ndjson", "{}\n");
    expect(key.startsWith(jobPrefix(mem, job))).toBe(true);
    expect(key.startsWith("test/fhir-api-export/")).toBe(true);
  });

  test("readLines splits across chunks and skips blank lines", async () => {
    const mem = memoryBulkStorage();
    const key = await mem.put("x", "a.ndjson", '{"id":"one"}\n\n{"id":"two"}\n{"id":"three"}');
    const lines: string[] = [];
    for await (const l of readLines(mem, key)) lines.push(l);
    expect(lines.map((l) => JSON.parse(l).id)).toEqual(["one", "two", "three"]);
    const none: string[] = [];
    for await (const l of readLines(mem, "missing")) none.push(l);
    expect(none).toEqual([]);
  });
});
