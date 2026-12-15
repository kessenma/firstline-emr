// Pure parts of the job runner and admin API: registry, view, confirm decisions, error text.
import { describe, expect, test } from "bun:test";
import type { FhirJob } from "@/db/schema/dataExchange";
import { stepFor, AVAILABLE_KINDS, availableKinds, type StepRegistry } from "./registry";
import {
  toJobView,
  importSummaryMessage,
  numericCounts,
  lockSecondsLeft,
  shouldNotifyImportFinished,
  sourceNamesFromJobs,
} from "./view";
import { parseConfirmBody, resolveDecisions, JobApiError } from "./confirm";
import { describeStepError } from "./runner";
import type { StepFunction } from "./types";
import { uploadExtension, exportPrefixOf } from "./files";

const step = (name: string): StepFunction => {
  const f: StepFunction = async () => ({ cursor: null, done: true, counts: {} });
  Object.defineProperty(f, "name", { value: name });
  return f;
};
const steps: StepRegistry = {
  exportAll: step("exportAll"),
  importPlan: step("importPlan"),
  importApply: step("importApply"),
};

function job(over: Partial<FhirJob> = {}): FhirJob {
  const t = new Date("2026-12-13T10:00:00Z");
  return {
    id: "00000000-0000-4000-8000-000000000001",
    kind: "import_file",
    status: "queued",
    cursor: null,
    counts: null,
    report: null,
    options: null,
    fileKey: null,
    fileName: "export.ndjson",
    fileSize: 10,
    connectionId: null,
    createdById: null,
    error: null,
    steps: 0,
    lockedUntil: null,
    startedAt: null,
    finishedAt: null,
    createdAt: t,
    updatedAt: t,
    ...over,
  };
}

describe("registry", () => {
  test("export_all steps while queued or running", () => {
    expect(stepFor("export_all", "queued", steps)).toBe(steps.exportAll);
    expect(stepFor("export_all", "running", steps)).toBe(steps.exportAll);
    expect(stepFor("export_all", "done", steps)).toBeNull();
  });
  test("import_file plans, then applies after confirmation", () => {
    expect(stepFor("import_file", "queued", steps)).toBe(steps.importPlan);
    expect(stepFor("import_file", "running", steps)).toBe(steps.importPlan);
    expect(stepFor("import_file", "awaiting_confirmation", steps)).toBeNull();
    expect(stepFor("import_file", "applying", steps)).toBe(steps.importApply);
  });
  test("pull and send are not available yet", () => {
    expect(stepFor("pull", "running", steps)).toBeNull();
    expect(stepFor("send", "running", steps)).toBeNull();
    expect(AVAILABLE_KINDS).toEqual(["export_all", "import_file"]);
    expect(availableKinds(steps)).toEqual(["export_all", "import_file"]);
  });
  test("pull and send once their steps are provided", () => {
    const more: StepRegistry = { ...steps, pull: step("pull"), send: step("send") };
    expect(availableKinds(more)).toEqual(["export_all", "import_file", "pull", "send"]);
    expect(stepFor("pull", "queued", more)).toBe(more.pull!);
    expect(stepFor("pull", "awaiting_confirmation", more)).toBeNull();
    expect(stepFor("pull", "applying", more)).toBe(more.importApply);
    expect(stepFor("send", "running", more)).toBe(more.send!);
    expect(stepFor("send", "applying", more)).toBeNull();
  });
});

describe("toJobView", () => {
  const now = new Date("2026-12-13T10:00:30Z");
  test("needsStep for a steppable job nobody holds", () => {
    expect(toJobView(job({ status: "running" }), "Amira", now).needsStep).toBe(true);
    expect(toJobView(job({ status: "applying" }), null, now).needsStep).toBe(true);
  });
  test("no needsStep while another caller holds it, or when nothing is left to step", () => {
    const held = job({ status: "running", lockedUntil: new Date("2026-12-13T10:01:00Z") });
    expect(toJobView(held, null, now).needsStep).toBe(false);
    expect(lockSecondsLeft(held, now)).toBe(30);
    const expired = job({ status: "running", lockedUntil: new Date("2026-12-13T10:00:00Z") });
    expect(toJobView(expired, null, now).needsStep).toBe(true);
    expect(lockSecondsLeft(expired, now)).toBeNull();
    for (const status of ["awaiting_confirmation", "done", "failed", "cancelled", "undone"] as const) {
      expect(toJobView(job({ status }), null, now).needsStep).toBe(false);
    }
  });
  test("dates as ISO strings, empty counts as {}", () => {
    const v = toJobView(job({ startedAt: new Date("2026-12-13T10:00:01Z") }), "Amira Haddad", now);
    expect(v.createdAt).toBe("2026-12-13T10:00:00.000Z");
    expect(v.startedAt).toBe("2026-12-13T10:00:01.000Z");
    expect(v.finishedAt).toBeNull();
    expect(v.counts).toEqual({});
    expect(v.createdByName).toBe("Amira Haddad");
  });
  test("an API client's export: client and level, counts, no report, file or step (P7-PAST-RUNS)", () => {
    const running = job({
      kind: "api_export",
      status: "running",
      fileName: null,
      options: { level: "group", group: "00000000-0000-4000-8000-0000000000aa", types: ["Patient"] },
      counts: { Patient: 3, Condition: 7, deleted: 1 },
      report: { byType: {}, files: [{ resourceType: "Patient", key: "dev/fhir-api-export/x/Patient.ndjson", lines: 3 }] } as never,
      createdById: "00000000-0000-4000-8000-0000000000bb",
      startedAt: new Date("2026-12-13T10:00:01Z"),
    });
    const v = toJobView(running, "Amira", now, "District reporting server");
    expect(v.apiExport).toEqual({ clientName: "District reporting server", level: "group" });
    expect(v.needsStep).toBe(false);
    expect(v.report).toBeNull();
    expect(v.fileName).toBeNull();
    expect(v.createdByName).toBeNull();
    expect(v.counts).toEqual({ Patient: 3, Condition: 7, deleted: 1 });
    expect(v.startedAt).toBe("2026-12-13T10:00:01.000Z");
    // A client row that is gone, and an unknown level.
    const gone = toJobView(job({ kind: "api_export", status: "done", options: { level: "everything" } }), null, now);
    expect(gone.apiExport).toEqual({ clientName: null, level: "system" });
    // Other kinds carry no apiExport.
    expect(toJobView(job(), null, now, "District reporting server").apiExport).toBeUndefined();
  });
});

describe("summary and log helpers", () => {
  test("one summary line from the report, no names", () => {
    const report = {
      byType: {
        Patient: { new: 12, matched: 0, possibleDuplicate: 1, changedHereKept: 0, skipped: [], failed: [] },
        Condition: {
          new: 40,
          matched: 2,
          possibleDuplicate: 0,
          changedHereKept: 1,
          skipped: [{ code: "patient_not_imported", message: "x", count: 3 }],
          failed: [{ code: "bad", message: "y", count: 1 }],
        },
        Practitioner: { new: 4, matched: 0, possibleDuplicate: 0, changedHereKept: 0, skipped: [], failed: [] },
      },
    };
    expect(importSummaryMessage(job({ report }))).toBe(
      "FHIR import finished: 12 new patients and 40 records added, 3 skipped, 1 failed. The report is in Admin dashboard → System Tools → Data Exchange.",
    );
    expect(importSummaryMessage(job({ report: { byType: {} } }))).toBe(
      "FHIR import finished: 0 new patients and 0 records added. The report is in Admin dashboard → System Tools → Data Exchange.",
    );
    expect(shouldNotifyImportFinished(job({ report }))).toBe(true);
  });
  test("a re-import that added nothing sends no notification", () => {
    const again = {
      byType: {
        Patient: { new: 0, matched: 16, possibleDuplicate: 0, changedHereKept: 0, skipped: [], failed: [] },
        Condition: {
          new: 0,
          matched: 30,
          possibleDuplicate: 0,
          changedHereKept: 2,
          skipped: [{ code: "already_on_chart", message: "x", count: 1 }],
          failed: [],
        },
        // Staff alone are not a change worth telling every admin about.
        Practitioner: { new: 1, matched: 0, possibleDuplicate: 0, changedHereKept: 0, skipped: [], failed: [] },
      },
    };
    expect(shouldNotifyImportFinished(job({ report: again }))).toBe(false);
    const oneRecord = {
      byType: { ...again.byType, Condition: { ...again.byType.Condition, new: 1 } },
    };
    expect(shouldNotifyImportFinished(job({ report: oneRecord }))).toBe(true);
  });
  test("an import's mission id is in its view; other kinds have none", () => {
    expect(toJobView(job({ options: { missionId: "m-1" } }), null, new Date()).missionId).toBe("m-1");
    expect(toJobView(job({ options: {} }), null, new Date()).missionId).toBeNull();
    expect(toJobView(job({ kind: "export_all", options: {} }), null, new Date()).missionId).toBeUndefined();
  });
  test("source names come from the imports' reports, by job and by source system", () => {
    const names = sourceNamesFromJobs([
      { id: "j1", report: { byType: {}, source: { system: "urn:a", name: "Riverside Clinic" } } },
      { id: "j2", report: { byType: {}, source: { system: "urn:b", name: null } } },
      { id: "j3", report: null },
    ]);
    expect(names.byJob.get("j1")).toBe("Riverside Clinic");
    expect(names.byJob.has("j2")).toBe(false);
    expect(names.bySystem.get("urn:a")).toBe("Riverside Clinic");
    expect(names.bySystem.has("urn:b")).toBe(false);
  });
  test("log counts keep numbers only", () => {
    expect(numericCounts({ Patient: 3, note: "Jane Doe", bad: NaN, x: 1 } as Record<string, unknown>)).toEqual({
      Patient: 3,
      x: 1,
    });
  });
  test("database errors keep only their code", () => {
    const pg = Object.assign(new Error('duplicate key value violates "x" Key (mrn)=(123)'), { code: "23505" });
    expect(describeStepError(pg)).toBe("Database error 23505");
    expect(describeStepError(new Error("File is not JSON lines\nline 2"))).toBe("File is not JSON lines");
    expect(describeStepError(new Error("x".repeat(400))).length).toBe(300);
    expect(describeStepError("nope")).toBe("Step failed");
  });
  test("an export's own folder is cleaned only when it is clearly the job's", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    expect(exportPrefixOf(job({ id, cursor: { prefix: `dev/fhir-export/${id}/` } }))).toBe(`dev/fhir-export/${id}/`);
    expect(exportPrefixOf(job({ id, cursor: { prefix: "dev/fhir-export/" } }))).toBeNull();
    expect(exportPrefixOf(job({ id, cursor: { prefix: "" } }))).toBeNull();
    expect(exportPrefixOf(job({ id, cursor: null }))).toBeNull();
  });
  test("upload extensions", () => {
    expect(uploadExtension("Export.NDJSON")).toBe(".ndjson");
    expect(uploadExtension("bundle.json")).toBe(".json");
    expect(uploadExtension("bulk.zip")).toBe(".zip");
    expect(uploadExtension("Patient.ndjson.gz")).toBe(".gz");
    expect(uploadExtension("notes.txt")).toBeNull();
    expect(uploadExtension("x.json.exe")).toBeNull();
  });
});

describe("confirm decisions", () => {
  const possible = [
    { incomingKey: "p1", existingPatientId: "a" },
    { incomingKey: "p2", existingPatientId: "b" },
  ];
  test("missing decisions default to new", () => {
    const { duplicates, unknownKeys } = resolveDecisions(possible, [{ incomingKey: "p2", decision: "merge" }]);
    expect(unknownKeys).toEqual([]);
    expect(duplicates.map((d) => d.decision)).toEqual(["new", "merge"]);
  });
  test("keys that aren't in the report are reported", () => {
    expect(resolveDecisions(possible, [{ incomingKey: "zz", decision: "new" }]).unknownKeys).toEqual(["zz"]);
  });
  test("body validation", () => {
    expect(parseConfirmBody(null)).toEqual({});
    expect(parseConfirmBody({})).toEqual({});
    expect(parseConfirmBody({ decisions: [{ incomingKey: "p1", decision: "merge" }] })).toEqual({
      decisions: [{ incomingKey: "p1", decision: "merge" }],
    });
    expect(() => parseConfirmBody({ decisions: "x" })).toThrow(JobApiError);
    try {
      parseConfirmBody({ decisions: [{ incomingKey: "p1", decision: "maybe" }] });
      throw new Error("expected a throw");
    } catch (e) {
      expect(e).toBeInstanceOf(JobApiError);
      expect((e as JobApiError).status).toBe(400);
      expect((e as JobApiError).details?.length).toBe(1);
    }
  });
});
