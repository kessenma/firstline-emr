import { describe, expect, test } from "bun:test";
import type { FhirJob } from "@/db/schema/dataExchange";
import type { FhirResource } from "../types";
import type { StepContext } from "../jobs/types";
import { readNdjson } from "../bundle";
import {
  EXPORT_ALL_NOTES,
  createExportAllStep,
  exportBasePath,
  type ExportAllCursor,
  type ExportSource,
  type ExportStorage,
} from "./exportAll";

/** In-memory object storage with storageService's key shape. */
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

/** A source over `count` made-up rows, `perRow` resources each. */
function source(name: string, resourceType: string, count: number, perRow = 1): ExportSource {
  const rows = Array.from({ length: count }, (_, i) => `${name}-${String(i).padStart(5, "0")}`);
  return {
    name,
    resourceType,
    async fetch(after, limit) {
      return rows
        .filter((k) => after === null || k > after)
        .slice(0, limit)
        .map((key) => ({
          key,
          resources: Array.from(
            { length: perRow },
            (_, j) => ({ resourceType, id: `${key}-${j}` }) as FhirResource,
          ),
        }));
    },
  };
}

const job = (cursor: unknown = null): FhirJob =>
  ({ id: "4f2b8c1e-0000-4000-8000-000000000001", kind: "export_all", cursor }) as unknown as FhirJob;

const ctx = (budgetMs: number): StepContext => ({
  budgetMs,
  now: () => new Date("2026-12-13T09:00:00Z"),
  serverUrl: "https://emr.example.org",
});

const SOURCES = () => [
  source("patients", "Patient", 7),
  source("diagnoses", "Condition", 3, 0), // patient-row source with nothing to say
  source("problems", "Condition", 5),
  source("obs", "Observation", 2, 0), // a type with no lines
  source("meds", "MedicationRequest", 4, 2),
  source("orders", "MedicationRequest", 3),
];

async function runToEnd(step: ReturnType<typeof createExportAllStep>, budgetMs: number) {
  let cursor: unknown = null;
  for (let i = 1; i <= 200; i++) {
    const r = await step(job(cursor), ctx(budgetMs));
    cursor = r.cursor;
    if (r.done) return { result: r, steps: i };
  }
  throw new Error("export did not finish");
}

describe("exportAllStep", () => {
  test("one step with a large budget: one file per type with lines, counts match", async () => {
    const { storage, objects } = memoryStorage();
    const step = createExportAllStep({ sources: SOURCES(), storage, batchSize: 50 });
    const { result, steps } = await runToEnd(step, 60_000);
    expect(steps).toBe(1);
    expect(result.nextStatus).toBe("done");
    expect(result.counts).toEqual({ Patient: 7, Condition: 5, MedicationRequest: 11 });
    expect(result.report?.files?.map((f) => [f.resourceType, f.lines])).toEqual([
      ["Patient", 7],
      ["Condition", 5],
      ["MedicationRequest", 11],
    ]);
    expect(result.report?.notes).toEqual([...EXPORT_ALL_NOTES]);
    expect(result.report?.byType).toEqual({});
    for (const f of result.report!.files!) {
      const parsed = readNdjson(objects.get(f.key)!);
      expect(parsed.issues).toEqual([]);
      expect(parsed.resources.length).toBe(f.lines);
      expect(parsed.resources.every((r) => r.resourceType === f.resourceType)).toBe(true);
      expect(f.key.startsWith(`dev/${exportBasePath(job().id)}/`)).toBe(true);
    }
    expect(objects.size).toBe(3); // no parts left
  });

  test("zero budget: resumes batch by batch, joins parts, same output", async () => {
    const { storage, objects } = memoryStorage();
    const step = createExportAllStep({ sources: SOURCES(), storage, batchSize: 2 });
    const { result, steps } = await runToEnd(step, 0);
    expect(steps).toBeGreaterThan(5);
    expect(result.counts).toEqual({ Patient: 7, Condition: 5, MedicationRequest: 11 });
    const files = result.report!.files!;
    expect(files.map((f) => f.lines)).toEqual([7, 5, 11]);
    const meds = readNdjson(objects.get(files[2].key)!).resources.map((r) => r.id);
    expect(meds.length).toBe(11);
    expect(new Set(meds).size).toBe(11);
    expect(meds[0]).toBe("meds-00000-0");
    expect(meds.at(-1)).toBe("orders-00002-0");
    expect([...objects.keys()].some((k) => k.includes(".part-"))).toBe(false);
    expect(objects.size).toBe(3);
  });

  test("a step whose cursor was lost is redone without duplicates; its part is cleaned up", async () => {
    const { storage, objects } = memoryStorage();
    const step = createExportAllStep({ sources: SOURCES(), storage, batchSize: 3 });
    const first = await step(job(null), ctx(0));
    expect(first.done).toBe(false);
    // The runner saved `first.cursor`; the next step's result is "lost" (crash before save).
    await step(job(structuredClone(first.cursor)), ctx(0));
    // Resume from the saved cursor again.
    let cursor: ExportAllCursor | null = structuredClone(first.cursor);
    let done = false;
    let last;
    while (!done) {
      last = await step(job(cursor), ctx(0));
      cursor = last.cursor;
      done = last.done;
    }
    expect(last!.counts).toEqual({ Patient: 7, Condition: 5, MedicationRequest: 11 });
    const patients = readNdjson(objects.get(last!.report!.files![0].key)!).resources.map((r) => r.id);
    expect(patients.length).toBe(7);
    expect(new Set(patients).size).toBe(7);
    expect(objects.size).toBe(3);
  });

  test("refuses to resume when the sources changed", async () => {
    const { storage } = memoryStorage();
    const step = createExportAllStep({ sources: SOURCES(), storage, batchSize: 2 });
    const first = await step(job(null), ctx(0));
    const other = createExportAllStep({ sources: [source("x", "Patient", 1)], storage, batchSize: 2 });
    await expect(other(job(first.cursor), ctx(0))).rejects.toThrow("sources changed");
  });

  test("a source that yields the wrong type is an error", async () => {
    const { storage } = memoryStorage();
    const bad: ExportSource = {
      name: "bad",
      resourceType: "Patient",
      fetch: async (after) => (after ? [] : [{ key: "1", resources: [{ resourceType: "Condition", id: "1" } as FhirResource] }]),
    };
    const step = createExportAllStep({ sources: [bad], storage });
    await expect(step(job(null), ctx(1000))).rejects.toThrow("produced a Condition");
  });

  test("nothing to export: done, no files", async () => {
    const { storage, objects } = memoryStorage();
    const step = createExportAllStep({ sources: [source("p", "Patient", 0)], storage });
    const r = await step(job(null), ctx(1000));
    expect(r.done).toBe(true);
    expect(r.report?.files).toEqual([]);
    expect(objects.size).toBe(0);
  });
});
