import { describe, expect, test } from "bun:test";
import type { JobView } from "@/lib/fhir/jobs/api";
import type { JobReport } from "@/lib/fhir/jobs/types";
import {
  checkImportFile,
  countsLine,
  describeJob,
  formatBytes,
  notTakenRows,
  reportRows,
  reportTotals,
  runSummary,
  sourceLabel,
  undoSummary,
} from "./jobDisplay";

const report: JobReport = {
  byType: {
    Condition: {
      new: 7,
      matched: 1,
      possibleDuplicate: 0,
      changedHereKept: 1,
      skipped: [{ code: "patient_not_imported", message: "Its patient was not imported", count: 2 }],
      failed: [],
    },
    Patient: { new: 3, matched: 0, possibleDuplicate: 1, changedHereKept: 0, skipped: [], failed: [] },
    Zebra: {
      new: 0,
      matched: 0,
      possibleDuplicate: 0,
      changedHereKept: 0,
      skipped: [],
      failed: [{ code: "bad", message: "Unreadable", count: 1 }],
    },
  },
  notTaken: { Immunization: 4, Encounter: 12, Empty: 0 },
};

const job = (over: Partial<JobView>): JobView => ({
  id: "j1",
  kind: "import_file",
  status: "done",
  counts: {},
  report: null,
  fileName: null,
  fileSize: null,
  error: null,
  steps: 0,
  createdById: null,
  createdByName: null,
  createdAt: "2026-12-13T10:00:00.000Z",
  startedAt: null,
  finishedAt: null,
  needsStep: false,
  ...over,
});

describe("describeJob", () => {
  test("a steppable job the page is stepping shows as working", () => {
    const s = describeJob(job({ status: "running", needsStep: true }), { live: true });
    expect(s).toMatchObject({ label: "Reading the file", tone: "working", paused: false });
    expect(describeJob(job({ status: "applying", needsStep: true }), { live: true }).label).toBe("Importing");
    expect(describeJob(job({ kind: "export_all", status: "running", needsStep: true }), { live: true }).label).toBe(
      "Exporting",
    );
  });

  test("a steppable job nobody is stepping shows as paused, not as progress", () => {
    const s = describeJob(job({ status: "running", needsStep: true }), { live: false });
    expect(s.paused).toBe(true);
    expect(s.label).toBe("Paused");
    expect(s.detail).toBe("Open this page to continue.");
  });

  test("a failed step stops the job with the reason", () => {
    const s = describeJob(job({ status: "applying", needsStep: true }), { live: true, stoppedError: "Network down" });
    expect(s).toMatchObject({ label: "Stopped", tone: "bad", paused: true, detail: "Network down" });
  });

  test("a job held by another window is not stepped from here", () => {
    const s = describeJob(job({ status: "running", needsStep: false }), { live: true });
    expect(s.label).toBe("Reading the file in another window");
    expect(s.paused).toBe(false);
  });

  test("final and waiting statuses", () => {
    expect(describeJob(job({ status: "awaiting_confirmation" }), { live: true }).label).toBe("Ready to review");
    expect(describeJob(job({ status: "failed", error: "Not a FHIR file" }), { live: true })).toMatchObject({
      label: "Failed",
      detail: "Not a FHIR file",
    });
    expect(describeJob(job({ status: "undone" }), { live: true }).label).toBe("Undone");
  });
});

describe("report", () => {
  test("rows come patients first, known types next, unknown types last", () => {
    expect(reportRows(report).map((r) => r.resourceType)).toEqual(["Patient", "Condition", "Zebra"]);
    const condition = reportRows(report)[1];
    expect(condition).toMatchObject({ label: "Problems", new: 7, skipped: 2, failed: 0 });
  });

  test("totals add every type and the types not taken", () => {
    expect(reportTotals(report)).toEqual({
      new: 10,
      matched: 1,
      possibleDuplicate: 1,
      changedHereKept: 1,
      skipped: 2,
      failed: 1,
      notTaken: 16,
    });
    expect(reportTotals(null).new).toBe(0);
  });

  test("not taken leaves out zeros and sorts by count", () => {
    expect(notTakenRows(report).map((r) => [r.label, r.count])).toEqual([
      ["Visits", 12],
      ["Immunizations", 4],
    ]);
  });

  test("undo summary reads the runner's undo block when present", () => {
    expect(undoSummary(report)).toBeNull();
    const withUndo = { ...report, undo: { removed: { Patient: 3 }, kept: [] } } as JobReport;
    expect(undoSummary(withUndo)).toEqual({ removed: { Patient: 3 }, kept: [] });
  });
});

describe("summaries", () => {
  test("counts line uses chart order and leaves out zeros", () => {
    expect(countsLine({ Condition: 40, Patient: 12, Observation: 0 })).toBe("Patients 12 · Problems 40");
    expect(countsLine({})).toBe("");
  });

  test("past run lines", () => {
    expect(runSummary(job({ report }))).toBe("10 new, 1 already here, 2 skipped, 1 failed");
    expect(
      runSummary(
        job({
          kind: "export_all",
          report: {
            byType: {},
            files: [
              { resourceType: "Patient", key: "a", lines: 3 },
              { resourceType: "Condition", key: "b", lines: 9 },
            ],
          },
        }),
      ),
    ).toBe("12 records in 2 files");
    expect(runSummary(job({ kind: "export_all", status: "running", counts: { Patient: 5 } }))).toBe(
      "5 records so far",
    );
    expect(runSummary(job({ kind: "export_all", status: "done", counts: { Patient: 5 } }))).toBe("5 records");
    const undone = job({
      status: "undone",
      report: { ...report, undo: { removed: { Patient: 3, Condition: 7 }, kept: [{ code: "edited", message: "Edited since", count: 1 }] } } as JobReport,
    });
    expect(runSummary(undone)).toBe("10 removed, 1 kept");
  });
});

describe("checkImportFile", () => {
  test("accepts the three formats, case-insensitive", () => {
    expect(checkImportFile({ name: "Patient.ndjson", size: 10 })).toBeNull();
    expect(checkImportFile({ name: "bundle.JSON", size: 10 })).toBeNull();
    expect(checkImportFile({ name: "Patient.ndjson.gz", size: 10 })).toBeNull();
    expect(checkImportFile({ name: "export.zip", size: 10 })).toBeNull();
  });

  test("refuses other types, empty and oversized files", () => {
    expect(checkImportFile({ name: "notes.pdf", size: 10 })).toContain(".zip");
    expect(checkImportFile({ name: "a.json", size: 0 })).toBe("The file is empty.");
    expect(checkImportFile({ name: "a.zip", size: 201 * 1024 * 1024 })).toBe("The file is larger than 200 MB.");
  });

  test("formatBytes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(null)).toBe("");
  });
});

describe("sourceLabel", () => {
  test("a file upload, a server, anything else", () => {
    expect(sourceLabel("urn:firstline:fhir-file")).toBe("A file");
    expect(sourceLabel("https://emr.example.test/apis/default/fhir")).toBe("emr.example.test");
    expect(sourceLabel("something")).toBe("something");
  });
});
