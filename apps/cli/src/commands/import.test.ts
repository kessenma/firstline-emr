import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { closeSync, mkdirSync, mkdtempSync, openSync, rmSync, writeFileSync, ftruncateSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ExitCode, type CliResult } from "@firstline/shared/cli";
import { run } from "../main";
import type { JobLike } from "../jobs";
import type { ExchangeIo } from "../files";
import { PAIR_CODE_TYPED, json, startFirstline, tempConfig, testIo } from "../fakeServer.test";

const DX = "/api/admin/data-exchange";
const BASE = `${DX}/jobs`;
const MISSION_A = "0b9c1f2e-1111-4a5b-8c9d-000000000001";

let fl: ReturnType<typeof startFirstline>;
let tmp: ReturnType<typeof tempConfig>;
let work: string;
let t: ReturnType<typeof testIo>;

function job(over: Partial<JobLike> = {}): JobLike {
  return {
    id: "job-1",
    kind: "import_file",
    status: "queued",
    counts: {},
    report: null,
    fileName: "charts.zip",
    fileSize: 100,
    error: null,
    steps: 0,
    createdById: "user-made-up-1",
    createdByName: "Amira Test",
    createdAt: "2026-12-14T11:59:00.000Z",
    startedAt: null,
    finishedAt: null,
    needsStep: true,
    ...over,
  };
}

const typeReport = (over = {}) => ({ new: 0, matched: 0, possibleDuplicate: 0, changedHereKept: 0, skipped: [], failed: [], ...over });
const preview = (dups = 0) => ({
  byType: { Patient: typeReport({ new: 3, possibleDuplicate: dups }), Condition: typeReport({ new: 5 }) },
  possibleDuplicates: Array.from({ length: dups }, (_, i) => ({
    incomingKey: `p${i + 1}`,
    existingPatientId: `e${i + 1}`,
    incomingLabel: `Patient ${i + 1} in the file: X. Y., born 1990`,
    existingLabel: `record no. 00000${i + 1}`,
  })),
});

interface Seen {
  uploads: Array<{ kind: string | null; missionId: string | null; name: string | null; content: string | null }>;
  confirm: unknown[];
  cancel: number;
  handOver: number;
  undo: number;
}

/** Import routes on the fake: list, upload, step (to the preview, then to done), decisions. */
function importRoutes(opts: { dups?: number; running?: JobLike[]; planned?: JobLike; missions?: Record<string, Array<{ id: string; name: string }>> } = {}): Seen {
  const seen: Seen = { uploads: [], confirm: [], cancel: 0, handOver: 0, undo: 0 };
  const auth = (req: Request) => fl.bearerOk(req);
  const awaiting = opts.planned ?? job({ status: "awaiting_confirmation", needsStep: false, report: preview(opts.dups ?? 0) });
  let phase: "plan" | "apply" = "plan";
  let steps = 0;
  fl.fake.on(`GET ${BASE}`, (req) => (auth(req) ? json({ jobs: opts.running ?? [] }) : json({ error: "Sign in first" }, 401)));
  fl.fake.on(`POST ${BASE}`, async (req, _u, body) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    const form = await new Response(body, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData();
    const file = form.get("file");
    seen.uploads.push({
      kind: form.get("kind") as string | null,
      missionId: form.get("missionId") as string | null,
      name: file && typeof file !== "string" ? file.name : null,
      content: file && typeof file !== "string" ? await file.text() : null,
    });
    return json({ job: job() }, 201);
  });
  fl.fake.on(`POST ${BASE}/job-1/step`, (req) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    steps++;
    if (phase === "plan") return json({ job: steps < 2 ? job({ status: "running" }) : awaiting });
    return json({ job: job({ status: "done", needsStep: false, counts: { patients: 3 }, report: { byType: { Patient: typeReport({ new: 3 }) } } }) });
  });
  fl.fake.on(`POST ${BASE}/job-1/confirm`, (req, _u, body) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    seen.confirm.push(JSON.parse(body || "{}"));
    phase = "apply";
    return json({ job: job({ status: "applying" }) });
  });
  fl.fake.on(`POST ${BASE}/job-1/cancel`, (req) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    seen.cancel++;
    return json({ job: { ...awaiting, status: "cancelled" } });
  });
  fl.fake.on(`POST ${BASE}/job-1/hand-over`, (req) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    seen.handOver++;
    return json({ job: awaiting, notified: true });
  });
  fl.fake.on(`POST ${BASE}/job-1/undo`, (req) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    seen.undo++;
    return json({
      job: job({
        status: "undone",
        needsStep: false,
        report: { byType: {}, undo: { removed: { patients: 3, listItems: 5 }, kept: [], at: "2026-12-14T12:30:00.000Z" } },
      }),
    });
  });
  fl.fake.on(`GET ${DX}/lookup`, (req, url) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    const known = opts.missions ?? {};
    return json({ missions: url.searchParams.getAll("mission").map((name) => ({ name, matches: known[name] ?? [] })), patients: [] });
  });
  return seen;
}

function newIo(opts: Parameters<typeof testIo>[0] = {}) {
  t = testIo({ ...opts, env: { FIRSTLINE_CONFIG: tmp.dir, ...(opts.env ?? {}) } });
  (t.io as ExchangeIo).cwd = work;
  return t;
}

const NDJSON = '{"resourceType":"Patient","id":"p-made-up-1"}\n';

beforeEach(async () => {
  tmp = tempConfig();
  work = mkdtempSync(join(tmpdir(), "fl-import-"));
  writeFileSync(join(work, "charts.ndjson"), NDJSON);
  t = testIo();
  fl = startFirstline({ now: () => t.io.now!(), scopes: ["export", "import"] });
  const io = newIo({ stdin: PAIR_CODE_TYPED });
  expect(await run(["login", fl.server], io.io)).toBe(ExitCode.Ok);
});
afterEach(() => {
  fl.fake.stop();
  tmp.cleanup();
  rmSync(work, { recursive: true, force: true });
});

describe("firstline import", () => {
  test("uploads the file, previews, applies when nothing needs a person, and says how to undo", async () => {
    const seen = importRoutes();
    const io = newIo();
    expect(await run(["import", "charts.ndjson"], io.io)).toBe(ExitCode.Ok);
    expect(seen.uploads).toEqual([{ kind: "import_file", missionId: null, name: "charts.ndjson", content: NDJSON }]);
    expect(seen.confirm).toEqual([{ decisions: [] }]);
    expect(io.stderr()).toContain("Job job-1");
    expect(io.stderr()).toContain("Preview:");
    expect(io.stderr()).toContain("3 new");
    expect(io.stdout()).toContain("done");
    expect(io.stdout()).toContain("firstline import undo job-1");
  });

  test("--mission puts the new patients in that mission", async () => {
    const seen = importRoutes({ missions: { "Clinic A": [{ id: MISSION_A, name: "Clinic A" }] } });
    const io = newIo();
    expect(await run(["import", "charts.ndjson", "--mission", "Clinic A"], io.io)).toBe(ExitCode.Ok);
    expect(seen.uploads[0].missionId).toBe(MISSION_A);
  });

  test("only one --mission (exit 2)", async () => {
    const seen = importRoutes();
    const io = newIo();
    expect(await run(["import", "charts.ndjson", "--mission", "a", "--mission", "b"], io.io)).toBe(ExitCode.Usage);
    expect(seen.uploads).toEqual([]);
  });

  test("a missing file, a folder or another kind of file is refused before upload (exit 2)", async () => {
    const seen = importRoutes();
    mkdirSync(join(work, "folder.zip"));
    writeFileSync(join(work, "notes.txt"), "made-up");
    for (const name of ["nothing.zip", "folder.zip", "notes.txt"]) {
      const io = newIo();
      expect(await run(["import", name], io.io)).toBe(ExitCode.Usage);
    }
    expect(seen.uploads).toEqual([]);
  });

  test("a file over 200 MB is refused before upload (exit 2)", async () => {
    const seen = importRoutes();
    const fd = openSync(join(work, "big.zip"), "w");
    ftruncateSync(fd, 200 * 1024 * 1024 + 1);
    closeSync(fd);
    const io = newIo();
    expect(await run(["import", "big.zip"], io.io)).toBe(ExitCode.Usage);
    expect(io.stderr()).toContain("200 MB");
    expect(seen.uploads).toEqual([]);
  });

  test("--dry-run prints the preview, cancels the job and writes nothing", async () => {
    const seen = importRoutes({ dups: 1 });
    const io = newIo();
    expect(await run(["import", "charts.ndjson", "--dry-run"], io.io)).toBe(ExitCode.Ok);
    expect(seen.cancel).toBe(1);
    expect(seen.confirm).toEqual([]);
    expect(seen.handOver).toBe(0);
    expect(io.stdout()).toContain("3 new");
    expect(io.stdout()).toContain("1 possible duplicate");
    expect(io.stdout()).toContain("nothing was imported");
  });

  test("--dry-run --json carries the preview", async () => {
    importRoutes();
    const io = newIo();
    expect(await run(["import", "charts.ndjson", "--dry-run", "--json"], io.io)).toBe(ExitCode.Ok);
    const r = JSON.parse(io.stdout()) as CliResult;
    expect((r.job as JobLike).report?.byType.Patient.new).toBe(3);
    expect(r.data).toEqual({ dryRun: true, cancelled: true });
  });

  test("possible duplicates without a terminal: the job is handed to the admins (exit 10)", async () => {
    const seen = importRoutes({ dups: 2 });
    const io = newIo();
    expect(await run(["import", "charts.ndjson"], io.io)).toBe(ExitCode.NeedsDecision);
    expect(seen.handOver).toBe(1);
    expect(seen.confirm).toEqual([]);
  });

  test("--duplicates new adds them as new patients, never merges", async () => {
    const seen = importRoutes({ dups: 2 });
    const io = newIo();
    expect(await run(["import", "charts.ndjson", "--duplicates", "new"], io.io)).toBe(ExitCode.Ok);
    expect(seen.confirm).toEqual([{ decisions: [{ incomingKey: "p1", decision: "new" }, { incomingKey: "p2", decision: "new" }] }]);
  });

  test("on a terminal, each possible duplicate is asked", async () => {
    const seen = importRoutes({ dups: 2 });
    const io = newIo({ tty: true, answers: ["merge", "new"] });
    expect(await run(["import", "charts.ndjson"], io.io)).toBe(ExitCode.Ok);
    expect(seen.confirm).toEqual([{ decisions: [{ incomingKey: "p1", decision: "merge" }, { incomingKey: "p2", decision: "new" }] }]);
  });

  test("on a terminal without duplicates, it asks before applying; --yes doesn't", async () => {
    let seen = importRoutes();
    let io = newIo({ tty: true, answers: ["n"] });
    expect(await run(["import", "charts.ndjson"], io.io)).toBe(ExitCode.NeedsDecision);
    expect(seen.confirm).toEqual([]);
    seen = importRoutes();
    io = newIo({ tty: true });
    expect(await run(["import", "charts.ndjson", "--yes"], io.io)).toBe(ExitCode.Ok);
    expect(seen.confirm.length).toBe(1);
  });

  test("another import running: exit 5 before uploading", async () => {
    const seen = importRoutes({ running: [job({ id: "job-other", status: "applying" })] });
    const io = newIo();
    expect(await run(["import", "charts.ndjson"], io.io)).toBe(ExitCode.WrongState);
    expect(seen.uploads).toEqual([]);
  });

  test("a file the server can't read fails with its reason (exit 1)", async () => {
    importRoutes({ planned: job({ status: "failed", needsStep: false, error: "The zip file can't be read." }) });
    const io = newIo();
    expect(await run(["import", "charts.ndjson"], io.io)).toBe(ExitCode.Failed);
    expect(io.stderr()).toContain("The zip file can't be read.");
  });
});

describe("firstline import undo", () => {
  test("--yes undoes the import and prints what was removed", async () => {
    const seen = importRoutes();
    const io = newIo();
    expect(await run(["import", "undo", "job-1", "--yes"], io.io)).toBe(ExitCode.Ok);
    expect(seen.undo).toBe(1);
    expect(io.stdout()).toContain("undone");
    expect(io.stdout()).toContain("patients 3");
  });

  test("without a terminal it needs --yes (exit 2)", async () => {
    const seen = importRoutes();
    const io = newIo();
    expect(await run(["import", "undo", "job-1"], io.io)).toBe(ExitCode.Usage);
    expect(seen.undo).toBe(0);
  });

  test("on a terminal it asks; no leaves the import as it is", async () => {
    let seen = importRoutes();
    let io = newIo({ tty: true, answers: ["no"] });
    expect(await run(["import", "undo", "job-1"], io.io)).toBe(ExitCode.Failed);
    expect(seen.undo).toBe(0);
    seen = importRoutes();
    io = newIo({ tty: true, answers: ["yes"] });
    expect(await run(["import", "undo", "job-1"], io.io)).toBe(ExitCode.Ok);
    expect(seen.undo).toBe(1);
  });

  test("an import that can't be undone is the wrong state (exit 5)", async () => {
    fl.fake.on(`POST ${BASE}/job-2/undo`, () => json({ error: "Only a finished import can be undone" }, 409));
    const io = newIo();
    expect(await run(["import", "undo", "job-2", "--yes"], io.io)).toBe(ExitCode.WrongState);
    expect(io.stderr()).toContain("Only a finished import can be undone");
  });
});
