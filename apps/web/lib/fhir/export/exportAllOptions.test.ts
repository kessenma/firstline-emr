import { describe, expect, test } from "bun:test";
import type { FhirJob } from "@/db/schema/dataExchange";
import type { FhirResource } from "../types";
import type { StepContext, StepFunction } from "../jobs/types";
import type { ApiFilter } from "../api/types";
import {
  EXPORT_ALL_NOTES,
  createExportAllStep,
  createExportAllStepFor,
  exportAllOptionsOf,
  type ExportSource,
  type ExportStorage,
} from "./exportAll";
import { parseExportAllOptions } from "../jobs/exportOptions";

function memoryStorage() {
  const objects = new Map<string, string>();
  let n = 0;
  const storage: ExportStorage = {
    async put(basePath, fileName, body) {
      const key = `dev/${basePath}/${String(++n).padStart(4, "0")}-${fileName}`;
      objects.set(key, body);
      return key;
    },
    async get(key) {
      return objects.get(key) ?? null;
    },
    async remove(key) {
      objects.delete(key);
    },
    async list(prefix) {
      return [...objects.keys()].filter((k) => k.startsWith(prefix));
    },
  };
  return { storage, objects };
}

/** Made-up rows, each in mission "m1" or "m2" by turns; honours a mission filter like the DB sources. */
function source(name: string, resourceType: string, count: number, seen: Array<ApiFilter | undefined> = []): ExportSource {
  const rows = Array.from({ length: count }, (_, i) => ({
    key: `${name}-${String(i).padStart(5, "0")}`,
    mission: i % 2 === 0 ? "m1" : "m2",
  }));
  return {
    name,
    resourceType,
    async fetch(after, limit, _ctx, filter) {
      seen.push(filter);
      return rows
        .filter((r) => after === null || r.key > after)
        .filter((r) => !filter || filter.missionIds === null || filter.missionIds.includes(r.mission))
        .slice(0, limit)
        .map((r) => ({ key: r.key, resources: [{ resourceType, id: r.key, meta: { tag: [r.mission] } } as unknown as FhirResource] }));
    },
  };
}

const SOURCES = (seen?: Array<ApiFilter | undefined>) => [
  source("org", "Organization", 1, seen),
  source("patients", "Patient", 7, seen),
  source("problems", "Condition", 5, seen),
  source("meds", "MedicationRequest", 4, seen),
];

const job = (cursor: unknown, options: Record<string, unknown> = {}): FhirJob =>
  ({ id: "4f2b8c1e-0000-4000-8000-000000000002", kind: "export_all", cursor, options }) as unknown as FhirJob;
const ctx: StepContext = { budgetMs: 0, now: () => new Date("2026-12-14T09:00:00Z"), serverUrl: "https://emr.example.org" };

async function runToEnd(step: StepFunction, options: Record<string, unknown> = {}) {
  let cursor: unknown = null;
  const results = [];
  for (let i = 0; i < 200; i++) {
    const r = await step(job(cursor, options), ctx);
    results.push(r);
    cursor = r.cursor;
    if (r.done) return { last: r, results };
  }
  throw new Error("export did not finish");
}

describe("export-all options (Phase 8)", () => {
  test("no options: the same bytes, cursors and report as the plain step", async () => {
    const a = memoryStorage();
    const b = memoryStorage();
    const c = memoryStorage();
    const plain = await runToEnd(createExportAllStep({ sources: SOURCES(), storage: a.storage, batchSize: 2 }) as StepFunction);
    const none = await runToEnd(
      createExportAllStepFor(exportAllOptionsOf({ options: {} }), { sources: SOURCES(), storage: b.storage, batchSize: 2 }) as StepFunction,
    );
    // An empty list stored by hand is no narrowing either.
    const empty = await runToEnd(
      createExportAllStepFor(exportAllOptionsOf({ options: { missionIds: [], types: [] } }), {
        sources: SOURCES(),
        storage: c.storage,
        batchSize: 2,
      }) as StepFunction,
    );
    expect(plain.results.length).toBeGreaterThan(3);
    expect(none.results).toEqual(plain.results);
    expect(empty.results).toEqual(plain.results);
    expect([...b.objects]).toEqual([...a.objects]);
    expect([...c.objects]).toEqual([...a.objects]);
    expect(plain.last.report?.notes).toEqual([...EXPORT_ALL_NOTES]);
  });

  test("missions go to every fetch as the Phase 7 filter; a note says so", async () => {
    const seen: Array<ApiFilter | undefined> = [];
    const { storage, objects } = memoryStorage();
    const options = exportAllOptionsOf({ options: { missionIds: ["m1"] } });
    const { last } = await runToEnd(createExportAllStepFor(options, { sources: SOURCES(seen), storage, batchSize: 50 }) as StepFunction);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((f) => f && f.missionIds?.join() === "m1" && !f.since && !f.until)).toBe(true);
    expect(last.counts).toEqual({ Organization: 1, Patient: 4, Condition: 3, MedicationRequest: 2 });
    expect(last.report?.notes).toEqual([...EXPORT_ALL_NOTES, "Only patients in 1 chosen mission."]);
    for (const body of objects.values()) expect(body).not.toContain('"m2"');
  });

  test("types keep only those sources", async () => {
    const { storage } = memoryStorage();
    const options = exportAllOptionsOf({ options: { types: ["Patient", "MedicationRequest"] } });
    const { last } = await runToEnd(createExportAllStepFor(options, { sources: SOURCES(), storage, batchSize: 50 }) as StepFunction);
    expect(last.report?.files?.map((f) => f.resourceType)).toEqual(["Patient", "MedicationRequest"]);
    expect(last.report?.notes?.at(-1)).toBe("Only these types: Patient, MedicationRequest.");
  });
});

describe("parseExportAllOptions", () => {
  const M1 = "33333333-3333-4333-8333-333333333333";
  const M2 = "44444444-4444-4444-8444-444444444444";
  const deps = {
    existingMissionIds: async (ids: string[]) => ids.filter((i) => i === M1),
    exportableTypes: async () => ["Organization", "Patient", "Condition", "MedicationRequest"],
  };
  test("nothing given is no narrowing", async () => {
    expect(await parseExportAllOptions({}, deps)).toEqual({});
  });
  test("known missions and types, deduplicated, types in file order", async () => {
    expect(
      await parseExportAllOptions({ missionIds: [M1, M1.toUpperCase()], types: ["Condition", "Patient", "Condition"] }, deps),
    ).toEqual({ missionIds: [M1], types: ["Patient", "Condition"] });
  });
  test("unknown, empty or malformed values are 400", async () => {
    for (const body of [
      { missionIds: [M2] },
      { missionIds: [] },
      { missionIds: "not-a-list" },
      { missionIds: ["Clinic A"] },
      { types: ["Binary"] },
      { types: [] },
      { types: [3] },
    ]) {
      await expect(parseExportAllOptions(body, deps)).rejects.toMatchObject({ status: 400 });
    }
  });
});
