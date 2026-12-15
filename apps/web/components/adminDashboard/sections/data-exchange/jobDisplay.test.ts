import { describe, expect, test } from "bun:test";
import type { JobView } from "@/lib/fhir/jobs/api";
import type { JobReport } from "@/lib/fhir/jobs/types";
import {
  apiExportTitle,
  importAddedNothing,
  largeImportWarning,
  VERY_LARGE_IMPORT_LINE,
  checkImportFile,
  countsLine,
  describeJob,
  formatBytes,
  mergedKeptNote,
  mergedSummary,
  missionLine,
  notTakenRows,
  pickCurrentImport,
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

  test("the send-existing run the background sender moves: never 'Paused · Open this page' (P6P-PANEL)", () => {
    const background = { done: 12, total: 40, remaining: 28, percent: 30 };
    const send = (needsStep: boolean) => job({ kind: "send", status: "running", needsStep });
    for (const [needsStep, live] of [[true, false], [true, true], [false, true], [false, false]] as const) {
      expect(describeJob(send(needsStep), { live }, background)).toEqual({
        label: "Sending in the background",
        tone: "working",
        paused: false,
        detail: "12 of 40 · 30%",
      });
    }
    // A step that failed on this page still says so.
    expect(describeJob(send(true), { live: true, stoppedError: "Network down" }, background).label).toBe("Stopped");
    // Without the background sender: the usual words.
    expect(describeJob(send(true), { live: false }, null).detail).toBe("Open this page to continue.");
    expect(describeJob(job({ kind: "send", status: "done" }), { live: false }, background).label).toBe("Done");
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

describe("API client exports, listed under API clients (Kyle, 2026-12-15)", () => {
  const api = (over: Partial<JobView> = {}) =>
    job({ kind: "api_export", apiExport: { clientName: "District reporting server", level: "group" }, ...over });

  test("running: exporting, never paused or asking for this page, whatever the page does", () => {
    for (const live of [true, false]) {
      expect(describeJob(api({ status: "running" }), { live })).toEqual({ label: "Exporting", tone: "working", paused: false });
    }
    expect(describeJob(api({ status: "done" }), { live: false }).label).toBe("Done");
    expect(describeJob(api({ status: "cancelled" }), { live: false }).label).toBe("Cancelled");
  });

  test("title with the client's name and the level", () => {
    expect(apiExportTitle(api())).toEqual({
      title: "FHIR API export · District reporting server",
      clientName: "District reporting server",
      level: "Mission level",
    });
    expect(apiExportTitle(api({ apiExport: { clientName: null, level: "system" } }))).toEqual({
      title: "FHIR API export · a removed system",
      clientName: "a removed system",
      level: "System level",
    });
    expect(apiExportTitle(api({ apiExport: { clientName: "Warehouse", level: "patient" } })).level).toBe("Patient level");
  });

  test("result: lines per record type in chart order, then deleted entries", () => {
    expect(runSummary(api({ counts: { Condition: 7, Patient: 3, deleted: 2 } }))).toBe("Patients 3 · Problems 7 · 2 deleted");
    expect(runSummary(api({ counts: { deleted: 1 } }))).toBe("1 deleted");
    expect(runSummary(api({ counts: {} }))).toBe("");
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

describe("pickCurrentImport", () => {
  const waiting = job({ id: "a", status: "awaiting_confirmation" });
  const doneOld = job({ id: "b", status: "done" });

  test("without a pin, the newest import that still needs something", () => {
    expect(pickCurrentImport([waiting, doneOld], null, false)?.id).toBe("a");
    expect(pickCurrentImport([doneOld], null, false)).toBeNull();
    expect(pickCurrentImport([waiting], null, true)).toBeNull();
  });

  test("a pinned run stays shown after it finishes (its report doesn't vanish)", () => {
    const sameRunDone = job({ id: "a", status: "done" });
    expect(pickCurrentImport([sameRunDone, doneOld], null, false)).toBeNull();
    expect(pickCurrentImport([sameRunDone, doneOld], "a", false)?.status).toBe("done");
    expect(pickCurrentImport([job({ id: "a", status: "cancelled" })], "a", false)?.status).toBe("cancelled");
  });
});

describe("summaries", () => {
  test("counts line uses chart order and leaves out zeros", () => {
    expect(countsLine({ Condition: 40, Patient: 12, Observation: 0 })).toBe("Patients 12 · Problems 40");
    expect(countsLine({})).toBe("");
  });

  test("past run lines: preview words while open", () => {
    expect(runSummary(job({ status: "awaiting_confirmation", report }))).toBe(
      "10 new, 1 already here, 2 skipped, 1 failed",
    );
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
    expect(runSummary(undone)).toBe("Undone: 10 removed, 1 kept");
  });

  test("past run lines: outcome words once a run has ended", () => {
    expect(runSummary(job({ status: "done", report }))).toBe(
      "3 patients and 7 records added, 2 skipped, 1 failed",
    );
    const onlyPatients: JobReport = {
      byType: { Patient: { new: 42, matched: 0, possibleDuplicate: 0, changedHereKept: 0, skipped: [], failed: [] } },
    };
    expect(runSummary(job({ status: "done", report: onlyPatients }))).toBe("42 patients added");
    expect(runSummary(job({ status: "done", report: { byType: {} } }))).toBe("Nothing new added");
    // A cancelled run keeps its preview report; it must not read as if 9 were added.
    expect(runSummary(job({ status: "cancelled", report }))).toBe("Cancelled before importing");
    expect(runSummary(job({ status: "undone", report }))).toBe("Undone");
    expect(runSummary(job({ status: "failed", report }))).toBe("");
  });

  test("merged possible duplicates: added-to line and the note after undo", () => {
    expect(mergedSummary(report)).toBeNull();
    expect(mergedKeptNote(report)).toBeNull();
    const one = { ...report, merged: { patients: 1, records: 5 } };
    expect(mergedSummary(one)).toBe("5 records added to an existing chart");
    expect(mergedKeptNote(one)).toBe("The chart you chose to add to was kept.");
    const two = { ...report, merged: { patients: 2, records: 1 } };
    expect(mergedSummary(two)).toBe("1 record added to 2 existing charts");
    expect(mergedKeptNote(two)).toBe("The charts you chose to add to were kept.");
  });

  test("mission line in the preview", () => {
    const missions = [{ id: "m1", name: "Amman Orthopedic Mission" }];
    expect(missionLine("m1", missions)).toBe("Mission for imported patients: Amman Orthopedic Mission");
    expect(missionLine(null, missions)).toBe("Mission for imported patients: none");
    expect(missionLine("gone", missions)).toBe("Mission for imported patients: one that is no longer listed");
    // A pull, with the same rule (Q55).
    expect(missionLine("m1", missions, "pull")).toBe("Mission for new patients from OpenEMR: Amman Orthopedic Mission");
    expect(missionLine(null, missions, "pull")).toBe("Mission for new patients from OpenEMR: none");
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
  test("the file's organization name, a file upload, a server, anything else", () => {
    expect(sourceLabel("urn:firstline:fhir-file")).toBe("A FHIR file");
    expect(sourceLabel("urn:firstline:fhir-file:organization:4f0e3c2a")).toBe("A FHIR file");
    expect(sourceLabel("urn:firstline:fhir-file:organization:4f0e3c2a", "Riverside Clinic")).toBe(
      "Riverside Clinic",
    );
    expect(sourceLabel("urn:firstline:fhir-file:organization:4f0e3c2a", "  ")).toBe("A FHIR file");
    expect(sourceLabel("https://emr.example.test/apis/default/fhir")).toBe("emr.example.test");
    expect(sourceLabel("something")).toBe("something");
  });
});

describe("importAddedNothing", () => {
  test("true for a pull that found nothing new", () => {
    expect(importAddedNothing({ byType: {}, notes: ["Nothing changed in OpenEMR since the last pull."] } as never)).toBe(true);
  });
  test("false when something was added or merged", () => {
    expect(
      importAddedNothing({ byType: { Patient: { new: 1, matched: 0, changedHereKept: 0, skipped: [], failed: [] } } } as never),
    ).toBe(false);
    expect(importAddedNothing({ byType: {}, merged: { patients: 1, records: 0 } } as never)).toBe(false);
  });
});

describe("largeImportWarning (Q31)", () => {
  test("nothing below 1,000 new patients", () => {
    expect(largeImportWarning(0)).toBeNull();
    expect(largeImportWarning(999)).toBeNull();
    expect(largeImportWarning(Number.NaN)).toBeNull();
  });

  test("from 1,000: the phone download line only", () => {
    expect(largeImportWarning(1000)).toEqual({
      line: "1,000 new patients. Every phone that signs in downloads them, which can take a while on a slow connection.",
      strongLine: null,
    });
    expect(largeImportWarning(4999)?.strongLine).toBeNull();
  });

  test("from 5,000: the stronger line as well", () => {
    const w = largeImportWarning(5000);
    expect(w?.strongLine).toBe(VERY_LARGE_IMPORT_LINE);
    expect(VERY_LARGE_IMPORT_LINE).toBe("This takes over a minute. Keep this page open.");
    expect(largeImportWarning(12345)?.line.startsWith("12,345 new patients.")).toBe(true);
  });
});
