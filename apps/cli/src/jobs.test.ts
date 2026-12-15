import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ExitCode, type CliResult } from "@firstline/shared/cli";
import { run } from "./main";
import { exitCodeForJob, type JobLike } from "./jobs";
import { PAIR_CODE_TYPED, json, startFirstline, tempConfig, testIo } from "./fakeServer.test";

const BASE = "/api/admin/data-exchange/jobs";

let fl: ReturnType<typeof startFirstline>;
let tmp: ReturnType<typeof tempConfig>;
let t: ReturnType<typeof testIo>;

function job(over: Partial<JobLike> = {}): JobLike {
  return {
    id: "job-1",
    kind: "import_file",
    status: "running",
    counts: {},
    report: null,
    fileName: "charts.zip",
    fileSize: 1000,
    error: null,
    steps: 0,
    createdById: "user-made-up-1",
    createdByName: "Amira Test",
    createdAt: "2026-12-14T11:59:00.000Z",
    startedAt: "2026-12-14T11:59:01.000Z",
    finishedAt: null,
    needsStep: true,
    ...over,
  };
}

const typeReport = (over = {}) => ({ new: 0, matched: 0, possibleDuplicate: 0, changedHereKept: 0, skipped: [], failed: [], ...over });

const dupReport = {
  byType: { Patient: typeReport({ new: 3, possibleDuplicate: 2 }) },
  possibleDuplicates: [
    { incomingKey: "p1", existingPatientId: "e1", incomingLabel: "Patient 1 in the file: O. K., born 1990", existingLabel: "record no. 000007" },
    { incomingKey: "p2", existingPatientId: "e2", incomingLabel: "Patient 2 in the file: L. M., born 1985", existingLabel: "record no. 000009" },
  ],
};

interface Steps {
  /** What each POST /step answers, in order (the last repeats). */
  answers: Array<{ job: JobLike; status?: number; headers?: Record<string, string> }>;
  afterConfirm?: Array<{ job: JobLike }>;
}

/** Job routes for job-1 on the fake, with the bearer check. Returns the bodies seen. */
function jobRoutes(s: Steps) {
  const seen = { confirm: [] as unknown[], handOver: 0, cancel: 0, steps: 0 };
  let queue = s.answers;
  let i = 0;
  const auth = (req: Request) => fl.bearerOk(req);
  const first = s.answers[0].job;
  fl.fake.on(`GET ${BASE}/job-1`, (req) => (auth(req) ? json({ job: { ...first, status: first.status } }) : json({ error: "Sign in first" }, 401)));
  fl.fake.on(`POST ${BASE}/job-1/step`, (req) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    seen.steps++;
    const a = queue[Math.min(i++, queue.length - 1)];
    return json({ job: a.job }, a.status ?? 200, a.headers ?? {});
  });
  fl.fake.on(`POST ${BASE}/job-1/confirm`, (req, _u, body) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    seen.confirm.push(JSON.parse(body || "{}"));
    queue = s.afterConfirm ?? [{ job: job({ status: "done", needsStep: false }) }];
    i = 0;
    return json({ job: job({ status: "applying" }) });
  });
  fl.fake.on(`POST ${BASE}/job-1/hand-over`, (req) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    seen.handOver++;
    return json({ job: first, notified: seen.handOver === 1 });
  });
  fl.fake.on(`POST ${BASE}/job-1/cancel`, () => {
    seen.cancel++;
    return json({ job: job({ status: "cancelled" }) });
  });
  return seen;
}

function newIo(opts: Parameters<typeof testIo>[0] = {}) {
  t = testIo({ ...opts, env: { FIRSTLINE_CONFIG: tmp.dir, ...(opts.env ?? {}) } });
  return t;
}

beforeEach(async () => {
  tmp = tempConfig();
  t = testIo();
  fl = startFirstline({ now: () => t.io.now!(), scopes: ["export", "import", "openemr"] });
  const io = newIo({ stdin: PAIR_CODE_TYPED });
  expect(await run(["login", fl.server], io.io)).toBe(ExitCode.Ok);
});
afterEach(() => {
  fl.fake.stop();
  tmp.cleanup();
});

describe("exit code of a finished job", () => {
  test("done 0, done with failures 7, failed 1, waiting 10", () => {
    expect(exitCodeForJob(job({ status: "done" }))).toBe(ExitCode.Ok);
    expect(exitCodeForJob(job({ status: "done", counts: { failed: 2 } }))).toBe(ExitCode.DoneWithProblems);
    const failedType = { byType: { Condition: typeReport({ failed: [{ code: "x", message: "No code", count: 1 }] }) } };
    expect(exitCodeForJob(job({ status: "done", report: failedType }))).toBe(ExitCode.DoneWithProblems);
    const send = { byType: {}, send: [{ patientId: "a", ready: false, reasons: ["No date of birth"], externalId: null, items: [] }] };
    expect(exitCodeForJob(job({ kind: "send", status: "done", report: send }))).toBe(ExitCode.DoneWithProblems);
    expect(exitCodeForJob(job({ status: "failed" }))).toBe(ExitCode.Failed);
    expect(exitCodeForJob(job({ status: "awaiting_confirmation" }))).toBe(ExitCode.NeedsDecision);
    expect(exitCodeForJob(job({ status: "undone" }))).toBe(ExitCode.Ok);
  });
});

describe("firstline jobs", () => {
  test("lists recent jobs; --kind filters; --limit is sent", async () => {
    fl.fake.on(`GET ${BASE}`, () =>
      json({ jobs: [job({ id: "job-a", kind: "export_all", status: "done" }), job({ id: "job-b", kind: "pull", status: "failed" })] }),
    );
    const io = newIo();
    expect(await run(["jobs", "--limit", "5", "--kind", "pull"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain("job-b");
    expect(io.stdout()).not.toContain("job-a");
    const call = fl.fake.calls.find((c) => c.path === BASE)!;
    expect(new URLSearchParams(call.search).get("limit")).toBe("5");
  });

  test("--limit must be a whole number (exit 2)", async () => {
    const io = newIo();
    expect(await run(["jobs", "--limit", "lots"], io.io)).toBe(ExitCode.Usage);
  });

  test("--json prints the jobs", async () => {
    fl.fake.on(`GET ${BASE}`, () => json({ jobs: [job({ id: "job-a", status: "done" })] }));
    const io = newIo();
    expect(await run(["jobs", "--json"], io.io)).toBe(ExitCode.Ok);
    const r = JSON.parse(io.stdout()) as CliResult;
    expect(r.jobs?.length).toBe(1);
    expect(r.cli.command).toBe("jobs");
  });
});

describe("firstline jobs show", () => {
  test("one job and its report", async () => {
    jobRoutes({ answers: [{ job: job({ status: "done", needsStep: false, report: { byType: { Patient: typeReport({ new: 4, matched: 1 }) } } }) }] });
    const io = newIo();
    expect(await run(["jobs", "show", "job-1"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain("Patient");
    expect(io.stdout()).toContain("4 new");
  });
  test("unknown job: exit 4", async () => {
    const io = newIo();
    expect(await run(["jobs", "show", "job-404"], io.io)).toBe(ExitCode.NotFound);
  });
});

describe("firstline jobs watch: the step loop (CD7)", () => {
  test("steps to done; the job id goes to stderr first", async () => {
    const seen = jobRoutes({
      answers: [
        { job: job({ counts: { Patient: 10 } }) },
        { job: job({ counts: { Patient: 20 } }) },
        { job: job({ status: "done", needsStep: false, counts: { Patient: 25 } }) },
      ],
    });
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.Ok);
    expect(seen.steps).toBe(3);
    expect(io.stderr().startsWith("Job job-1\n")).toBe(true);
    expect(io.stderr()).toContain("Patient 20");
    expect(io.stdout()).toContain("done");
  });

  test("a job another caller holds: waits Retry-After, then steps again", async () => {
    jobRoutes({
      answers: [
        { job: job({ needsStep: false }), headers: { "Retry-After": "5" } },
        { job: job({ status: "done", needsStep: false }) },
      ],
    });
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.Ok);
    expect(io.sleeps).toEqual([5000]);
  });

  test("done with problems: exit 7", async () => {
    jobRoutes({ answers: [{ job: job({ status: "done", needsStep: false, counts: { failed: 1 } }) }] });
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.DoneWithProblems);
  });

  test("failed: exit 1 with the job's error", async () => {
    jobRoutes({ answers: [{ job: job({ status: "failed", needsStep: false, error: "The file has no patients" }) }] });
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.Failed);
    expect(io.stderr()).toContain("The file has no patients");
  });

  test("server errors for 2 minutes: exit 8 with the resume line", async () => {
    jobRoutes({ answers: [{ job: job(), status: 502 }] });
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.Unreachable);
    expect(io.stderr()).toContain("firstline jobs watch job-1");
    expect(io.sleeps.reduce((a, b) => a + b, 0)).toBe(120_000);
  });

  test("Ctrl-C: stepping stops, the job is left (no cancel), exit 130", async () => {
    const seen = jobRoutes({ answers: [{ job: job({ needsStep: false }), headers: { "Retry-After": "3" } }] });
    const io = newIo({ onSleep: (_ms, n) => n === 2 && t.abort.abort() });
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.Interrupted);
    expect(seen.cancel).toBe(0);
    expect(io.stderr()).toContain("firstline jobs watch job-1");
  });

  test("a key revoked mid-run: exit 3", async () => {
    let n = 0;
    jobRoutes({ answers: [{ job: job() }] });
    fl.fake.on(`POST ${BASE}/job-1/step`, (req) => {
      if (++n === 2) fl.state.revoked = true;
      return fl.bearerOk(req) ? json({ job: job() }) : json({ error: "This key was revoked" }, 401);
    });
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.KeyRefused);
    expect(io.stderr()).toContain("revoked");
  });

  test("a FHIR API client's export isn't stepped here: exit 5", async () => {
    const seen = jobRoutes({ answers: [{ job: job({ kind: "api_export", apiExport: { clientName: "x", level: "system" } }) }] });
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.WrongState);
    expect(seen.steps).toBe(0);
  });

  test("--json: one CliResult with the job and its id", async () => {
    jobRoutes({ answers: [{ job: job({ status: "done", needsStep: false }) }] });
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1", "--json"], io.io)).toBe(ExitCode.Ok);
    const lines = io.stdout().trim().split("\n");
    expect(lines.length).toBe(1);
    const r = JSON.parse(lines[0]) as CliResult<JobLike>;
    expect(r.cli.jobId).toBe("job-1");
    expect(r.cli.exitCode).toBe(0);
    expect(r.job?.status).toBe("done");
  });
});

describe("firstline jobs watch: waiting for a decision (CD8, CD16)", () => {
  const waiting = (report: unknown) => job({ status: "awaiting_confirmation", needsStep: false, report: report as JobLike["report"] });

  test("no possible duplicates, no terminal: applies and steps to done", async () => {
    const seen = jobRoutes({ answers: [{ job: waiting({ byType: { Patient: typeReport({ new: 3 }) } }) }] });
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.Ok);
    expect(seen.confirm).toEqual([{ decisions: [] }]);
    expect(io.stderr()).toContain("3 new");
  });

  test("possible duplicates, no terminal: hand over to the admins, exit 10", async () => {
    const seen = jobRoutes({ answers: [{ job: waiting(dupReport) }] });
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.NeedsDecision);
    expect(seen.handOver).toBe(1);
    expect(seen.confirm).toEqual([]);
    expect(io.stderr()).toContain("2 possible duplicates");
    expect(io.stderr()).toContain("admins");
  });

  test("hand-over not built on the server yet: still exit 10, says the admins weren't told", async () => {
    jobRoutes({ answers: [{ job: waiting(dupReport) }] });
    fl.fake.on(`POST ${BASE}/job-1/hand-over`, () => json({ error: "The command line isn't available on this server yet" }, 501));
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.NeedsDecision);
    expect(io.stderr()).toContain("couldn't tell the admins");
  });

  test("--duplicates new: confirms every one as new, never merges", async () => {
    const seen = jobRoutes({ answers: [{ job: waiting(dupReport) }] });
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1", "--duplicates", "new"], io.io)).toBe(ExitCode.Ok);
    expect(seen.confirm).toEqual([
      {
        decisions: [
          { incomingKey: "p1", decision: "new" },
          { incomingKey: "p2", decision: "new" },
        ],
      },
    ]);
  });

  test("on a terminal: asks one by one (merge or new)", async () => {
    const seen = jobRoutes({ answers: [{ job: waiting(dupReport) }] });
    const io = newIo({ tty: true, answers: ["m", "huh", "new"] });
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.Ok);
    expect(seen.confirm).toEqual([
      {
        decisions: [
          { incomingKey: "p1", decision: "merge" },
          { incomingKey: "p2", decision: "new" },
        ],
      },
    ]);
    expect(io.stderr()).toContain("record no. 000007");
  });

  test("on a terminal without duplicates: asks to apply; no leaves it waiting (exit 10, no notice)", async () => {
    const seen = jobRoutes({ answers: [{ job: waiting({ byType: { Patient: typeReport({ new: 3 }) } }) }] });
    const io = newIo({ tty: true, answers: ["n"] });
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.NeedsDecision);
    expect(seen.confirm).toEqual([]);
    expect(seen.handOver).toBe(0);
    const yes = newIo({ tty: true, answers: ["y"] });
    expect(await run(["jobs", "watch", "job-1"], yes.io)).toBe(ExitCode.Ok);
  });

  test("--yes applies without asking when there are no duplicates", async () => {
    const seen = jobRoutes({ answers: [{ job: waiting({ byType: { Patient: typeReport({ new: 3 }) } }) }] });
    const io = newIo({ tty: true });
    expect(await run(["jobs", "watch", "job-1", "--yes"], io.io)).toBe(ExitCode.Ok);
    expect(seen.confirm.length).toBe(1);
  });

  test("a confirm refused as the wrong state: exit 5", async () => {
    jobRoutes({ answers: [{ job: waiting({ byType: {} }) }] });
    fl.fake.on(`POST ${BASE}/job-1/confirm`, () => json({ error: "The job isn't waiting for a confirmation" }, 409));
    const io = newIo();
    expect(await run(["jobs", "watch", "job-1"], io.io)).toBe(ExitCode.WrongState);
  });
});

describe("firstline jobs cancel", () => {
  test("--yes cancels without asking; the job id goes to stderr; --json has the job", async () => {
    const seen = jobRoutes({ answers: [{ job: job({ kind: "export_all", status: "running" }) }] });
    const io = newIo();
    expect(await run(["jobs", "cancel", "job-1", "--yes", "--json"], io.io)).toBe(ExitCode.Ok);
    expect(seen.cancel).toBe(1);
    expect(io.stderr()).toContain("Job job-1");
    const r = JSON.parse(io.stdout()) as CliResult;
    expect(r.cli.command).toBe("jobs cancel");
    expect((r.job as JobLike).status).toBe("cancelled");
  });

  test("without --yes and no terminal: refused before any call (exit 2)", async () => {
    const seen = jobRoutes({ answers: [{ job: job() }] });
    const io = newIo();
    expect(await run(["jobs", "cancel", "job-1"], io.io)).toBe(ExitCode.Usage);
    expect(seen.cancel).toBe(0);
    expect(io.stderr()).toContain("--yes");
  });

  test("on a terminal: asks; no leaves the job (exit 1), yes cancels", async () => {
    const seen = jobRoutes({ answers: [{ job: job() }] });
    const no = newIo({ tty: true, answers: ["n"] });
    expect(await run(["jobs", "cancel", "job-1"], no.io)).toBe(ExitCode.Failed);
    expect(seen.cancel).toBe(0);
    const yes = newIo({ tty: true, answers: ["y"] });
    expect(await run(["jobs", "cancel", "job-1"], yes.io)).toBe(ExitCode.Ok);
    expect(seen.cancel).toBe(1);
  });

  test("a job that can't be cancelled now: exit 5; an unknown job: exit 4", async () => {
    fl.fake.on(`POST ${BASE}/job-1/cancel`, () => json({ error: "This job can't be cancelled now" }, 409));
    const io = newIo();
    expect(await run(["jobs", "cancel", "job-1", "--yes"], io.io)).toBe(ExitCode.WrongState);
    expect(io.stderr()).toContain("can't be cancelled now");
    const gone = newIo();
    expect(await run(["jobs", "cancel", "job-404", "--yes"], gone.io)).toBe(ExitCode.NotFound);
  });
});
