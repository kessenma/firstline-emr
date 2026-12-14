// Pure helpers of the OpenEMR panels (connectionDisplay.ts) and the job words for pull and send.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { resolve } from "path";
import type { JobView } from "@/lib/fhir/jobs/api";
import type { SendPatientReport } from "@/lib/fhir/jobs/types";
import type { ConnectionView } from "@/lib/fhir/remote/api";
import {
  groupItems,
  certificateFactRows,
  fingerprintLines,
  hostOf,
  notSentRows,
  pinExpiryWarning,
  SEND_CONTENTS,
  pinnedLine,
  patientSummary,
  patientUnchanged,
  plainSupportText,
  readSignInResult,
  sendFailures,
  sendHeader,
  sendProgress,
  sendRunSummary,
  setupSteps,
  signInErrorMessage,
} from "./connectionDisplay";
import { describeJob, runSummary } from "./jobDisplay";

function conn(over: { lastPullAt?: string | null; signedIn?: boolean; lastSendAt?: string | null } = {}): ConnectionView {
  return {
    baseUrl: "https://emr.example.org/apis/default/fhir",
    privateNetwork: false,
    serverSoftware: "OpenEMR",
    serverVersion: "8.6.0",
    fhirVersion: "4.0.1",
    capabilities: {},
    pull: { clientId: "p", publicJwk: { kty: "RSA" }, setupPath: "Admin → System → API Clients", lastPullAt: over.lastPullAt ?? null },
    send: {
      clientId: "s",
      signedIn: over.signedIn ?? false,
      signedInAs: null,
      refreshTokenExpiresAt: null,
      tokenHint: null,
      lastSendAt: over.lastSendAt ?? null,
      prescriptions: true,
    },
    documentCategory: "medical_record",
    lastOkAt: null,
    lastError: null,
    counts: { patients: 0, listItems: 0, notes: 0, orders: 0 },
    createdAt: "2026-12-01T00:00:00.000Z",
  };
}

describe("setup steps", () => {
  test("nothing connected: all to do", () => {
    expect(setupSteps(null, {})).toEqual({ address: "todo", pull: "todo", send: "todo" });
  });
  test("tests decide; before a test, a past pull or send counts as done", () => {
    expect(setupSteps(conn(), {})).toEqual({ address: "done", pull: "todo", send: "todo" });
    expect(setupSteps(conn({ lastPullAt: "2026-12-02T00:00:00Z", signedIn: true, lastSendAt: "2026-12-02T00:00:00Z" }), {})).toEqual({
      address: "done",
      pull: "done",
      send: "done",
    });
    expect(
      setupSteps(conn({ lastPullAt: "2026-12-02T00:00:00Z" }), {
        pull: { ok: false, message: "refused" },
        send: { ok: true, message: "works" },
      }),
    ).toEqual({ address: "done", pull: "attention", send: "done" });
  });
});

describe("sign-in result", () => {
  test("reads ?signedIn and ?signInError", () => {
    expect(readSignInResult("?section=data-exchange&signedIn=1")).toEqual({ ok: true });
    expect(readSignInResult("?signInError=state")).toEqual({ ok: false, code: "state" });
    expect(readSignInResult("?section=data-exchange")).toBeNull();
  });
  test("plain words per code; the exchange error names where to enable the client", () => {
    expect(signInErrorMessage("exchange", "Admin → System → API Clients")).toContain("Admin → System → API Clients");
    expect(signInErrorMessage("denied", "x")).toContain("allow access");
    expect(signInErrorMessage("something-new", "x")).toBe("Couldn't reach OpenEMR's sign-in. Try again.");
  });
});

const report: SendPatientReport[] = [
  {
    patientId: "p1",
    ready: true,
    reasons: [],
    externalId: "x1",
    items: [
      { kind: "patient", localId: "p1", outcome: "created" },
      { kind: "problem", localId: "i1", outcome: "created" },
      { kind: "problem", localId: "i2", outcome: "refused", reason: "Condition: title too short" },
      { kind: "note", localId: "n1", outcome: "not_sent", reason: "Not sent yet" },
    ],
  },
  { patientId: "p2", ready: false, reasons: ["No gender", "No date of birth"], externalId: null, items: [] },
  {
    patientId: "p3",
    ready: true,
    reasons: [],
    externalId: "x3",
    items: [
      { kind: "patient", localId: "p3", outcome: "unchanged" },
      { kind: "allergy", localId: "a1", outcome: "changed_there", reason: "Changed in OpenEMR since Firstline sent it" },
    ],
  },
];

function unchangedPatient(id: string): SendPatientReport {
  return {
    patientId: id,
    ready: true,
    reasons: [],
    externalId: `x-${id}`,
    items: [
      { kind: "patient", localId: id, outcome: "unchanged" },
      { kind: "summary", localId: `s-${id}`, outcome: "unchanged" },
      { kind: "care_team", localId: `c-${id}`, outcome: "not_sent", reason: "Care team members are Firstline users" },
    ],
  };
}

function job(over: Partial<JobView>): JobView {
  return {
    id: "j",
    kind: "send",
    status: "done",
    counts: {},
    report: null,
    fileName: null,
    fileSize: null,
    error: null,
    steps: 0,
    createdById: null,
    createdByName: null,
    createdAt: "2026-12-13T00:00:00.000Z",
    startedAt: null,
    finishedAt: null,
    needsStep: false,
    ...over,
  };
}

describe("send results", () => {
  test("items grouped by kind and outcome with distinct reasons, chart order", () => {
    expect(groupItems(report[0].items)).toEqual([
      { kind: "patient", label: "Patient details", outcome: "created", count: 1, reasons: [] },
      { kind: "problem", label: "Problem", outcome: "created", count: 1, reasons: [] },
      { kind: "problem", label: "Problem", outcome: "refused", count: 1, reasons: ["Condition: title too short"] },
      { kind: "note", label: "Note", outcome: "not_sent", count: 1, reasons: ["Not sent yet"] },
    ]);
  });

  test("one line per patient", () => {
    expect(patientSummary(report[0])).toEqual({ label: "Sent, 1 item failed", tone: "bad" });
    expect(patientSummary(report[1])).toEqual({ label: "Not sent", tone: "attention" });
    expect(patientSummary(report[2])).toEqual({ label: "Sent, 1 changed in OpenEMR", tone: "attention" });
    expect(patientSummary({ ...report[0], items: [report[0].items[0]] })).toEqual({ label: "Sent", tone: "good" });
    expect(patientSummary(unchangedPatient("u1"))).toEqual({ label: "Unchanged", tone: "muted" });
  });

  test("unchanged: ready, and every item unchanged or not sent by design", () => {
    expect(patientUnchanged(unchangedPatient("u1"))).toBe(true);
    expect(patientUnchanged(report[0])).toBe(false); // created and refused items
    expect(patientUnchanged(report[1])).toBe(false); // not ready
    expect(patientUnchanged(report[2])).toBe(false); // kept in OpenEMR
    expect(patientUnchanged({ ...unchangedPatient("u2"), items: [] })).toBe(false);
  });

  test("failures across the send, most first, content-free reasons", () => {
    const j = job({ report: { byType: {}, send: report } });
    expect(sendFailures(j)).toEqual([
      { message: "Allergy: Changed in OpenEMR since Firstline sent it", count: 1 },
      { message: "Not ready: No date of birth", count: 1 },
      { message: "Not ready: No gender", count: 1 },
      { message: "Problem: Condition: title too short", count: 1 },
    ]);
    expect(sendFailures(null)).toEqual([]);
  });

  test("progress and past-runs summary", () => {
    expect(sendProgress(job({ counts: { patients: 5, patientsDone: 2 } }))).toEqual({ done: 2, total: 5, notReady: 0 });
    expect(sendRunSummary(job({ counts: { patients: 5, patientsDone: 2 } }))).toBe("2 of 5 patients");
    expect(sendRunSummary(job({ report: { byType: {}, send: report } }))).toBe("2 sent, 1 with failures, 1 not ready");
    expect(runSummary(job({ report: { byType: {}, send: report } }))).toBe("2 sent, 1 with failures, 1 not ready");
  });

  test("a send where nothing changed says so (Kyle, 2026-12-13): \"2 unchanged\"; mixed lists each", () => {
    const two = [unchangedPatient("u1"), unchangedPatient("u2")];
    expect(sendRunSummary(job({ report: { byType: {}, send: two } }))).toBe("2 unchanged");
    expect(runSummary(job({ report: { byType: {}, send: two } }))).toBe("2 unchanged");
    const sentOne = { ...report[0], items: [report[0].items[0]] };
    const mixed = [sentOne, unchangedPatient("u1"), report[1]];
    expect(sendRunSummary(job({ report: { byType: {}, send: mixed } }))).toBe("1 sent, 1 unchanged, 1 not ready");
    expect(sendRunSummary(job({ report: { byType: {}, send: [report[1]] } }))).toBe("1 not ready");
    expect(sendRunSummary(job({ report: { byType: {}, send: [unchangedPatient("u1")] } }))).toBe("1 unchanged");
  });

  test("the header counts ready patients only; not ready apart", () => {
    // Finished: 3 picked, 1 not ready.
    const done = job({
      counts: { patients: 3, patientsDone: 3, notReady: 1 },
      report: { byType: {}, send: [unchangedPatient("u1"), unchangedPatient("u2"), report[1]] },
    });
    expect(sendProgress(done)).toEqual({ done: 2, total: 2, notReady: 1 });
    expect(sendHeader(done)).toBe("2 of 2 patients");
    expect(sendRunSummary(done)).toBe("2 unchanged, 1 not ready");
    // Running: 1 of 3 done and it wasn't ready; the rest are still counted.
    const running = job({ status: "running", counts: { patients: 3, patientsDone: 1, notReady: 1 }, report: { byType: {}, send: [report[1]] } });
    expect(sendHeader(running)).toBe("0 of 2 patients");
    // Counts without notReady (older rows): the report says it.
    expect(sendProgress(job({ counts: { patients: 3, patientsDone: 3 }, report: { byType: {}, send: [report[1], unchangedPatient("u1"), unchangedPatient("u2")] } }))).toEqual({ done: 2, total: 2, notReady: 1 });
    // Nobody ready, or nothing known yet.
    expect(sendHeader(job({ counts: { patients: 1, patientsDone: 1, notReady: 1 }, report: { byType: {}, send: [report[1]] } }))).toBe("No patient was ready");
    expect(sendHeader(job({ counts: {} }))).toBe("Send to OpenEMR");
    expect(sendHeader(job({ counts: { patients: 1, patientsDone: 0 } }))).toBe("0 of 1 patient");
    expect(sendRunSummary(job({ counts: { patients: 3, patientsDone: 1, notReady: 1 } }))).toBe("0 of 2 patients, 1 not ready");
  });

  test("reasons read plainly: no plan references, no repeated 'Not sent:'", () => {
    const reason = "Not sent: OpenEMR stores a health-concern Condition as a medical problem (V10)";
    expect(groupItems([{ kind: "chief_complaint", localId: "c", outcome: "not_sent", reason }])).toEqual([
      {
        kind: "chief_complaint",
        label: "Chief complaint",
        outcome: "not_sent",
        count: 1,
        reasons: ["OpenEMR stores a health-concern Condition as a medical problem"],
      },
    ]);
  });

  test("pull and send runs have their own working words", () => {
    const live = { live: true };
    expect(describeJob(job({ kind: "pull", status: "running", needsStep: true }), live).label).toBe("Pulling from OpenEMR");
    expect(describeJob(job({ kind: "pull", status: "applying", needsStep: true }), live).label).toBe("Importing");
    expect(describeJob(job({ kind: "send", status: "running", needsStep: true }), live).label).toBe("Sending");
    expect(describeJob(job({ kind: "import_file", status: "running", needsStep: true }), live).label).toBe("Reading the file");
  });
});

describe("not sent to OpenEMR (support.ts)", () => {
  test("plain text without plan references or code spans", () => {
    expect(plainSupportText("OpenEMR has no FamilyMemberHistory resource (O5).")).toBe("OpenEMR has no FamilyMemberHistory resource.");
    expect(plainSupportText("requires a US NPI (O8, D9).")).toBe("requires a US NPI.");
    expect(plainSupportText("Mission medicine order line (`med_orders`)")).toBe("Mission medicine order line");
  });

  test("lists what never or doesn't go, and what comes later, with a reason each", () => {
    const rows = notSentRows();
    const keys = rows.map((r) => r.key);
    expect(keys).not.toContain("family_history"); // in the Firstline summary document (Q17)
    expect(keys).not.toContain("social_history");
    expect(keys).not.toContain("chief_complaint"); // in the Firstline summary too (Q17 follow-up)
    expect(keys).toContain("staff");
    expect(keys).toContain("messaging");
    expect(keys).not.toContain("visit"); // sent from Phase 4 on
    expect(keys).not.toContain("labs"); // one text document per visit (Q76)
    expect(keys).not.toContain("problem");
    for (const r of rows) {
      expect(r.why.length).toBeGreaterThan(0);
      expect(r.why).not.toMatch(/\([A-Z]\d/);
      expect(r.record).not.toContain("`");
    }
  });

  test("hostOf", () => {
    expect(hostOf("https://emr.example.org:9300/apis/default/fhir")).toBe("emr.example.org:9300");
    expect(hostOf("not a url")).toBe("not a url");
    expect(hostOf(null)).toBe("");
  });
});

describe("trusted server certificate (Q35)", () => {
  const FP = "E8:84:E3:57:CB:4A:0B:A6:79:D4:28:94:07:9F:D2:DA:E6:1F:10:BC:16:CC:A0:F7:25:B9:DC:16:5F:E5:1C:12";
  const now = new Date("2026-12-13T12:00:00Z");
  const inDays = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString();

  test("expiry warning from 14 days before; none earlier, none without a date", () => {
    expect(pinExpiryWarning(null, now)).toBeNull();
    expect(pinExpiryWarning("not a date", now)).toBeNull();
    expect(pinExpiryWarning(inDays(15), now)).toBeNull();
    expect(pinExpiryWarning(inDays(14), now)).toBe(
      "The trusted server certificate expires on 2026-12-27 (in 14 days). Renew it on the OpenEMR server before then, and check it again here.",
    );
    expect(pinExpiryWarning(inDays(0.5), now)).toContain("(in 1 day)");
    expect(pinExpiryWarning(inDays(-1), now)).toBe(
      "The trusted server certificate expired on 2026-12-12, so Firstline no longer connects. Renew it on the OpenEMR server, then check it again here.",
    );
  });

  test("the fingerprint in two lines; the facts; the status line", () => {
    expect(fingerprintLines(FP)).toEqual([FP.slice(0, 47), FP.slice(48)]);
    expect(fingerprintLines("AB:CD")).toEqual(["AB:CD"]);
    expect(
      certificateFactRows({
        subject: "emr.clinic.internal",
        issuer: "emr.clinic.internal",
        validFrom: "2026-12-01T00:00:00.000Z",
        validTo: "2027-12-01T00:00:00.000Z",
        fingerprint256: FP,
        selfSigned: true,
        namesHost: true,
        publiclyTrusted: false,
        problem: null,
      }),
    ).toEqual([
      { label: "Made out to", value: "emr.clinic.internal" },
      { label: "Issued by", value: "emr.clinic.internal (the server itself)" },
      { label: "Valid until", value: "2027-12-01" },
    ]);
    expect(pinnedLine({ fingerprint256: FP, expiresAt: "2027-12-01T00:00:00.000Z" })).toBe(
      "Trusted: SHA-256 E8:84:E3:57:CB:4A:0B:A6… · expires 2027-12-01",
    );
    expect(pinnedLine({ fingerprint256: FP, expiresAt: null })).toBe("Trusted: SHA-256 E8:84:E3:57:CB:4A:0B:A6…");
  });
});

describe("what a send takes", () => {
  // The panel, its confirm dialog and the docs' send page name the same records (Phase 4 added
  // visits, vitals, lab results and prescriptions).
  const docs = readFileSync(resolve(import.meta.dir, "../../../../../docs/content/docs/openemr/send.mdx"), "utf8");
  const intro = docs.split("## Send")[0].replace(/\s+/g, " ");
  for (const word of ["problems", "allergies", "medicines", "surgeries", "visits", "vitals", "lab results", "prescriptions", "medicine orders", "finished notes", "summary"]) {
    test(word, () => {
      expect(SEND_CONTENTS).toContain(word);
      expect(intro).toContain(word);
    });
  }
});
