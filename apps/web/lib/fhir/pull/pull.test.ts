// Pull job stages against an in-memory OpenEMR export (testSupport.ts), a folder standing in for
// the bucket and a stub import plan. No database. The DB test (pull.db.test.ts) runs the real
// import plan and apply.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FhirJob } from "@/db/schema/dataExchange";
import type { StepContext, StepFunction, StepResult } from "../jobs/types";
import { folderImportStore, type ImportObjectStore } from "../import/store";
import { RemoteError } from "../remote/types";
import { PinnedCertificateError, PIN_MESSAGES } from "../remote/pinnedCert";
import { makePullStep, MAX_TRANSIENT, PULL_MESSAGES } from "./step";
import {
  FAKE_BASE,
  FakeExportServer,
  fakePullJob,
  fixtureNdjson,
  madeUpMedicines,
  memoryPullStore,
  stepUntilParked,
  type MemoryPullStore,
} from "./testSupport";
import { FIXTURE_ROOT } from "../import/testSupport";
import type { PullCursor } from "./types";

const FIXTURE = fixtureNdjson(join(FIXTURE_ROOT, "openemr-8.6.0"));
const PATIENT_IDS = FIXTURE.Patient.map((l) => (JSON.parse(l) as { id: string }).id);
const OLD = "2026-01-01T00:00:00Z";

let t = 0;
const now = () => new Date(t);
const sleep = async (ms: number) => {
  t += Math.max(0, ms);
};
let dir: string;
let objects: ImportObjectStore;
let store: MemoryPullStore;
let planCalls: Array<{ job: FhirJob; lines: Record<string, number>; text: string }>;

function ctx(budgetMs = 8_000): StepContext {
  return { budgetMs, now, serverUrl: "https://firstline.test.example" };
}

function medicinesFor(ids: string[], lastUpdated = OLD) {
  return Object.fromEntries(ids.map((id) => [id, madeUpMedicines(id, lastUpdated)]));
}

function server(over: { files?: Record<string, string[]>; medicines?: Record<string, never[] | unknown[]> } = {}) {
  return new FakeExportServer({
    clock: now,
    advance: (ms) => {
      t += ms;
    },
    files: over.files ?? FIXTURE,
    medicines: (over.medicines ?? medicinesFor(PATIENT_IDS)) as never,
  });
}

function stepWith(emr: FakeExportServer, extra: { plan?: (job: FhirJob) => Promise<StepResult> } = {}): StepFunction {
  return makePullStep({
    store,
    client: () => emr,
    objects,
    sleep,
    plan:
      extra.plan ??
      (async (job) => {
        const path = join(dir, job.fileKey!);
        const text = gunzipSync(readFileSync(path)).toString("utf8");
        const lines: Record<string, number> = {};
        for (const l of text.split("\n").filter(Boolean)) {
          const type = (JSON.parse(l) as { resourceType: string }).resourceType;
          lines[type] = (lines[type] ?? 0) + 1;
        }
        planCalls.push({ job, lines, text });
        return {
          cursor: { stage: "planned", stagedKey: `${job.fileKey}.plan.ndjson` },
          done: false,
          counts: { resources: Object.values(lines).reduce((a, b) => a + b, 0) },
          nextStatus: "awaiting_confirmation",
          report: { byType: {}, notes: ["from the plan"] },
        };
      }),
  }) as unknown as StepFunction;
}

/** Object keys left in the folder store. */
function storedKeys(): string[] {
  const out: string[] = [];
  const walk = (d: string, rel: string) => {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name), `${rel}${e.name}/`);
      else out.push(`${rel}${e.name}`);
    }
  };
  walk(dir, "");
  return out;
}

beforeEach(() => {
  t = Date.parse("2026-12-13T10:00:00Z");
  dir = mkdtempSync(join(tmpdir(), "pull-test-"));
  objects = folderImportStore(dir);
  store = memoryPullStore();
  planCalls = [];
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("pull step", () => {
  test("export running → done, then download, medicines and the import plan", async () => {
    const emr = server();
    emr.pollsUntilDone = 2;
    emr.retryAfter = 3;
    const { job, steps } = await stepUntilParked(stepWith(emr), fakePullJob(), ctx());
    expect(job.status).toBe("awaiting_confirmation");
    expect(steps).toBeGreaterThanOrEqual(1);
    expect(emr.starts).toEqual([{}]);
    expect(emr.pollTimes.length).toBe(3);
    expect(planCalls.length).toBe(1);
    const plan = planCalls[0];
    // Every fixture line, plus two medicines per exported patient (V16).
    for (const [type, lines] of Object.entries(FIXTURE)) expect(plan.lines[type]).toBe(lines.length);
    expect(plan.lines.MedicationRequest).toBe(PATIENT_IDS.length * 2);
    expect(emr.searches.sort()).toEqual([...PATIENT_IDS].sort());
    // The import's source system is the connection's base URL without the trailing slash.
    expect((plan.job.options as { sourceSystem?: string }).sourceSystem).toBe(FAKE_BASE);
    expect(plan.job.fileKey).toBe(`${fakePullJob().fileKey}/import.ndjson.gz`);
    const report = job.report as { pull?: { files: number; medicineSearches: number; since: string | null }; notes?: string[] };
    expect(report.pull?.since).toBeNull();
    expect(report.pull?.medicineSearches).toBe(PATIENT_IDS.length);
    expect(report.pull?.files).toBe(Object.keys(FIXTURE).length + 1);
    expect(report.notes).toContain("from the plan");
    // The server's transactionTime is kept on the job for the next pull's _since.
    expect(store.options[job.id]?.transactionTime).toBeTruthy();
    // Only the import's staged plan may stay; downloaded files are removed after planning.
    expect(storedKeys()).toEqual([]);
  });

  test("never polls before Retry-After, and returns within the budget while waiting", async () => {
    const emr = server();
    emr.pollsUntilDone = 3;
    emr.retryAfter = 20;
    const step = stepWith(emr);
    let job = fakePullJob();
    const budget = 8_000;
    let n = 0;
    while (job.status === "running" && n++ < 50) {
      const before = t;
      const r = await step(job, ctx(budget));
      // A waiting step gives the request back before the budget is used up.
      if (!r.done && r.nextStatus === undefined) expect(t - before).toBeLessThanOrEqual(budget);
      job = { ...job, cursor: r.cursor, report: (r.report as never) ?? job.report, status: r.nextStatus ?? job.status };
    }
    expect(job.status).toBe("awaiting_confirmation");
    for (let i = 1; i < emr.pollTimes.length; i++) {
      expect(emr.pollTimes[i] - emr.pollTimes[i - 1]).toBeGreaterThanOrEqual(20_000);
    }
    expect(emr.pollTimes.length).toBe(4);
    expect(n).toBeGreaterThan(3);
  });

  test("a short Retry-After is waited out inside one step", async () => {
    const emr = server();
    emr.pollsUntilDone = 1;
    emr.retryAfter = 2;
    const r = await stepWith(emr)(fakePullJob(), ctx(8_000));
    expect(emr.pollTimes.length).toBe(2);
    expect(emr.pollTimes[1] - emr.pollTimes[0]).toBe(2_000);
    expect(r.nextStatus).toBe("awaiting_confirmation");
  });

  test("a failed export fails the job with a content-free reason", async () => {
    const emr = server();
    emr.failExport = "export status: 500";
    await expect(stepWith(emr)(fakePullJob(), ctx())).rejects.toThrow("OpenEMR couldn't finish the export (export status: 500)");
    expect(planCalls.length).toBe(0);
  });

  test("transient errors wait and retry; too many in a row fail the job", async () => {
    const emr = server();
    emr.pollErrors = [new RemoteError("transient", "export status: 503", { retryAfter: 30 })];
    const step = stepWith(emr);
    const first = await step(fakePullJob(), ctx());
    expect(first.done).toBe(false);
    expect(first.error).toBe(PULL_MESSAGES.retrying);
    const c = first.cursor as unknown as PullCursor;
    expect(c.stage).toBe("poll");
    expect(c.transient).toBe(1);
    expect(Date.parse(c.notBefore!) - emr.pollTimes[0]).toBe(30_000);
    const { job } = await stepUntilParked(step, { ...fakePullJob(), cursor: c as never }, ctx());
    expect(job.status).toBe("awaiting_confirmation");
    expect(emr.pollTimes[1] - emr.pollTimes[0]).toBeGreaterThanOrEqual(30_000);

    const emr2 = server();
    emr2.pollErrors = Array.from({ length: MAX_TRANSIENT + 1 }, () => new RemoteError("transient", "export status: 503"));
    await expect(stepUntilParked(stepWith(emr2), fakePullJob(), ctx())).rejects.toThrow(PULL_MESSAGES.gaveUp);
    expect(store.errors).toContain(PULL_MESSAGES.gaveUp);
  });

  test("an auth error stops the pull and marks the connection", async () => {
    const emr = server();
    emr.pollErrors = [new RemoteError("auth", "export status: 401")];
    await expect(stepWith(emr)(fakePullJob(), ctx())).rejects.toThrow(PULL_MESSAGES.auth);
    expect(store.errors).toEqual([PULL_MESSAGES.auth]);
  });

  test("a refused trusted certificate (Q35) stops the pull with its own reason", async () => {
    const emr = server();
    emr.pollErrors = [new PinnedCertificateError("changed", PIN_MESSAGES.changed)];
    await expect(stepWith(emr)(fakePullJob(), ctx())).rejects.toThrow(PIN_MESSAGES.changed);
    expect(store.errors).toEqual([PIN_MESSAGES.changed]);
    // Any other connection failure still reads "couldn't be reached".
    const emr2 = server();
    emr2.pollErrors = [new RemoteError("connection", "export status: refused")];
    await expect(stepWith(emr2)(fakePullJob(), ctx())).rejects.toThrow(PULL_MESSAGES.unreachable);
  });

  test("resumes after a step boundary, and a replayed step stores nothing twice", async () => {
    const emr = server();
    emr.callMs = 1_000; // every OpenEMR call costs a second: the work spreads over many steps
    const step = stepWith(emr);
    let job = fakePullJob();
    let replayed = 0;
    for (let n = 0; n < 200 && job.status === "running"; n++) {
      const r = await step(job, ctx(4_000));
      const next = { ...job, cursor: r.cursor, report: (r.report as never) ?? job.report, status: r.nextStatus ?? job.status };
      // Every other step is "lost" (the request died before the runner saved it): run it again.
      if (n % 2 === 1 && next.status === "running") {
        replayed++;
        continue;
      }
      job = next;
    }
    expect(job.status).toBe("awaiting_confirmation");
    expect(replayed).toBeGreaterThanOrEqual(3);
    const plan = planCalls[0];
    expect(plan.lines.MedicationRequest).toBe(PATIENT_IDS.length * 2);
    expect(plan.lines.Patient).toBe(PATIENT_IDS.length);
    // No resource twice in the combined file.
    const ids = plan.text.split("\n").filter(Boolean).map((l) => {
      const r = JSON.parse(l) as { resourceType: string; id: string };
      return `${r.resourceType}/${r.id}`;
    });
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("medicines a search can't read are counted and the pull goes on", async () => {
    const emr = server();
    emr.searchErrors = [new RemoteError("validation", "MedicationRequest search: 400")];
    const { job } = await stepUntilParked(stepWith(emr), fakePullJob(), ctx());
    expect(job.status).toBe("awaiting_confirmation");
    expect(planCalls[0].lines.MedicationRequest).toBe((PATIENT_IDS.length - 1) * 2);
    expect((job.report as { notes?: string[] }).notes?.some((n) => n.includes("Medicines couldn't be read"))).toBe(true);
  });

  test("an export that carries medicine lines (7.0.x) needs no per-patient searches", async () => {
    const meds = PATIENT_IDS.slice(0, 2).flatMap((id) => madeUpMedicines(id, OLD).map((r) => JSON.stringify(r)));
    const emr = server({ files: { ...FIXTURE, MedicationRequest: meds } });
    const { job } = await stepUntilParked(stepWith(emr), fakePullJob(), ctx());
    expect(job.status).toBe("awaiting_confirmation");
    expect(emr.searches).toEqual([]);
    expect(planCalls[0].lines.MedicationRequest).toBe(4);
  });

  test("a later pull sends _since and reads medicines of known patients changed since", async () => {
    const since = "2026-12-10T00:00:00.000Z";
    // One patient changed in OpenEMR (export line newer than since), one known patient got a new
    // medicine, everything else is older than since.
    const changedPatient = JSON.parse(FIXTURE.Patient[0]) as { id: string; meta?: { lastUpdated?: string } };
    changedPatient.meta = { ...(changedPatient.meta ?? {}), lastUpdated: "2026-12-12T00:00:00Z" };
    const files = {
      ...Object.fromEntries(
        Object.entries(FIXTURE).map(([k, v]) => [
          k,
          v.map((l) => {
            const r = JSON.parse(l) as { meta?: Record<string, unknown> };
            r.meta = { ...(r.meta ?? {}), lastUpdated: OLD };
            return JSON.stringify(r);
          }),
        ]),
      ),
    };
    files.Patient[0] = JSON.stringify(changedPatient);
    const medicines = medicinesFor(PATIENT_IDS);
    medicines[PATIENT_IDS[3]] = [...medicines[PATIENT_IDS[3]], ...madeUpMedicines(`${PATIENT_IDS[3]}-new`, "2026-12-11T00:00:00Z")];
    store.known = PATIENT_IDS;
    const emr = server({ files, medicines });
    const { job } = await stepUntilParked(stepWith(emr), fakePullJob({ options: { since } }), ctx());
    expect(emr.starts).toEqual([{ since }]);
    expect(job.status).toBe("awaiting_confirmation");
    expect(new Set(emr.searches)).toEqual(new Set(PATIENT_IDS));
    expect(planCalls[0].lines.Patient).toBe(1);
    expect(planCalls[0].lines.MedicationRequest).toBe(2);
    expect((job.report as { pull?: { since: string } }).pull?.since).toBe(since);
  });

  test("a later pull with nothing new ends as done and moves the last pull time", async () => {
    const since = "2026-12-10T00:00:00.000Z";
    const old = Object.fromEntries(
      Object.entries(FIXTURE).map(([k, v]) => [
        k,
        v.map((l) => JSON.stringify({ ...(JSON.parse(l) as object), meta: { lastUpdated: OLD } })),
      ]),
    );
    store.known = PATIENT_IDS;
    const emr = server({ files: old });
    const { job } = await stepUntilParked(stepWith(emr), fakePullJob({ options: { since } }), ctx());
    expect(job.status).toBe("done");
    expect(planCalls.length).toBe(0);
    expect((job.report as { notes?: string[] }).notes).toContain(PULL_MESSAGES.nothingNew);
    expect(store.pulled.length).toBe(1);
    expect(store.pulled[0].transactionTime).toBe(store.options[job.id]?.transactionTime ?? null);
    expect(storedKeys()).toEqual([]);
  });

  test("refuses to go on when the connection changed or lost its pull sign-in", async () => {
    store.conn = { ...store.conn!, id: "00000000-0000-4000-8000-0000000000c2" };
    await expect(stepWith(server())(fakePullJob(), ctx())).rejects.toThrow(PULL_MESSAGES.connectionChanged);
    store = memoryPullStore();
    store.conn = { ...store.conn!, baseUrl: "https://other.example/apis/default/fhir" };
    await expect(stepWith(server())(fakePullJob(), ctx())).rejects.toThrow(PULL_MESSAGES.connectionChanged);
    store = memoryPullStore();
    store.conn = { ...store.conn!, pullPrivateKeyEnc: null };
    await expect(stepWith(server())(fakePullJob(), ctx())).rejects.toThrow(PULL_MESSAGES.noPullSignIn);
    store = memoryPullStore(null);
    await expect(stepWith(server())(fakePullJob(), ctx())).rejects.toThrow(PULL_MESSAGES.noConnection);
    await expect(stepWith(server())(fakePullJob({ fileKey: null }), ctx())).rejects.toThrow(PULL_MESSAGES.filesGone);
  });
});
