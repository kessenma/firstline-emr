import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { ExitCode, type CliResult } from "@firstline/shared/cli";
import { run } from "../main";
import type { JobLike } from "../jobs";
import type { BinaryStdout, ExchangeIo } from "../files";
import { PAIR_CODE_TYPED, json, startFirstline, tempConfig, testIo } from "../fakeServer.test";

const DX = "/api/admin/data-exchange";
const BASE = `${DX}/jobs`;
const MISSION_A = "0b9c1f2e-1111-4a5b-8c9d-000000000001";
const MISSION_B = "0b9c1f2e-1111-4a5b-8c9d-000000000002";

let fl: ReturnType<typeof startFirstline>;
let tmp: ReturnType<typeof tempConfig>;
let work: string;
let t: ReturnType<typeof testIo>;
let stdoutBytes: Buffer[];

const FILES: Record<string, string> = {
  Patient: '{"resourceType":"Patient","id":"p-made-up-1"}\n{"resourceType":"Patient","id":"p-made-up-2"}\n',
  Condition: '{"resourceType":"Condition","id":"c-made-up-1"}\n',
};

function job(over: Partial<JobLike> = {}): JobLike {
  return {
    id: "job-1",
    kind: "export_all",
    status: "running",
    counts: {},
    report: null,
    fileName: null,
    fileSize: null,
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

const doneExport = (files = FILES, lines?: Record<string, number>) =>
  job({
    status: "done",
    needsStep: false,
    counts: { patients: 2 },
    report: {
      byType: {},
      files: Object.entries(files).map(([type, body]) => ({
        resourceType: type,
        key: `test/exports/job-1/${type}.ndjson`,
        lines: lines?.[type] ?? body.split("\n").filter(Boolean).length,
      })),
    },
  });

interface Seen {
  created: unknown[];
  fileCalls: string[];
  list: number;
}

/** Export routes on the fake: list, create, step (running, then done), files, lookup. */
function exportRoutes(opts: { running?: JobLike[][]; done?: JobLike; files?: Record<string, string>; missions?: Record<string, Array<{ id: string; name: string }>> } = {}): Seen {
  const seen: Seen = { created: [], fileCalls: [], list: 0 };
  const auth = (req: Request) => fl.bearerOk(req);
  const done = opts.done ?? doneExport();
  const files = opts.files ?? FILES;
  fl.fake.on(`GET ${BASE}`, (req) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    const lists = opts.running ?? [[]];
    const jobs = lists[Math.min(seen.list, lists.length - 1)];
    seen.list++;
    return json({ jobs });
  });
  fl.fake.on(`POST ${BASE}`, (req, _u, body) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    seen.created.push(JSON.parse(body));
    return json({ job: job({ status: "queued" }) }, 201);
  });
  let steps = 0;
  fl.fake.on(`POST ${BASE}/job-1/step`, (req) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    steps++;
    return json({ job: steps < 2 ? job({ status: "running", counts: { patients: 1 } }) : done });
  });
  fl.fake.on(`GET ${BASE}/job-1`, (req) => (auth(req) ? json({ job: done }) : json({ error: "Sign in first" }, 401)));
  for (const type of Object.keys(FILES)) {
    fl.fake.on(`GET ${BASE}/job-1/files/${type}`, (req, url) => {
      if (!auth(req)) return json({ error: "Sign in first" }, 401);
      seen.fileCalls.push(`${type}${url.search}`);
      if (url.searchParams.get("stream") !== "1") return new Response(null, { status: 302, headers: { location: "https://storage.example.org/x" } });
      return new Response(files[type], { headers: { "content-type": "application/fhir+ndjson" } });
    });
  }
  fl.fake.on(`GET ${DX}/lookup`, (req, url) => {
    if (!auth(req)) return json({ error: "Sign in first" }, 401);
    const known = opts.missions ?? {};
    return json({
      missions: url.searchParams.getAll("mission").map((name) => ({ name, matches: known[name] ?? [] })),
      patients: [],
    });
  });
  return seen;
}

function newIo(opts: Parameters<typeof testIo>[0] & { stdoutTTY?: boolean } = {}) {
  t = testIo({ ...opts, env: { FIRSTLINE_CONFIG: tmp.dir, ...(opts.env ?? {}) } });
  stdoutBytes = [];
  const stdout: BinaryStdout = { isTTY: opts.stdoutTTY ?? false, write: async (c) => void stdoutBytes.push(Buffer.from(c)) };
  (t.io as ExchangeIo).stdout = stdout;
  (t.io as ExchangeIo).cwd = work;
  return t;
}

/** Entries of a zip, read through its central directory. */
function unzip(zip: Buffer): Record<string, string> {
  let eocd = zip.length - 22;
  while (eocd >= 0 && zip.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  const out: Record<string, string> = {};
  for (let n = 0; n < count; n++) {
    const csize = zip.readUInt32LE(p + 20);
    const nameLength = zip.readUInt16LE(p + 28);
    const offset = zip.readUInt32LE(p + 42);
    const name = zip.subarray(p + 46, p + 46 + nameLength).toString();
    const start = offset + 30 + zip.readUInt16LE(offset + 26) + zip.readUInt16LE(offset + 28);
    out[name] = inflateRawSync(zip.subarray(start, start + csize)).toString();
    p += 46 + nameLength + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32);
  }
  return out;
}

beforeEach(async () => {
  tmp = tempConfig();
  work = mkdtempSync(join(tmpdir(), "fl-export-"));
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

describe("firstline export all", () => {
  test("steps the job and writes every file into one owner-only zip, streamed through the app", async () => {
    const seen = exportRoutes();
    const io = newIo();
    expect(await run(["export", "all", "--out", "charts.zip"], io.io)).toBe(ExitCode.Ok);
    const path = join(work, "charts.zip");
    expect(unzip(readFileSync(path))).toEqual({ "Patient.ndjson": FILES.Patient, "Condition.ndjson": FILES.Condition });
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(readdirSync(work)).toEqual(["charts.zip"]);
    expect(seen.created).toEqual([{ kind: "export_all" }]);
    expect(seen.fileCalls).toEqual(["Patient?stream=1", "Condition?stream=1"]);
    expect(io.stderr()).toContain("Job job-1");
    expect(io.stdout()).toContain("charts.zip");
    expect(io.stdout()).toContain("Patient");
    expect(io.stdout()).toContain("2 lines");
  });

  test("the default name is firstline-export-<date>.zip", async () => {
    exportRoutes();
    const io = newIo();
    expect(await run(["export", "all"], io.io)).toBe(ExitCode.Ok);
    expect(readdirSync(work)).toEqual(["firstline-export-2026-12-14.zip"]);
  });

  test("--mission by name or id and --types narrow the job", async () => {
    const seen = exportRoutes({ missions: { "Clinic A": [{ id: MISSION_A, name: "Clinic A" }], [MISSION_B]: [{ id: MISSION_B, name: "Clinic B" }] } });
    const io = newIo();
    const code = await run(["export", "all", "--mission", "Clinic A", "--mission", MISSION_B, "--types", "Patient, Condition", "--out", "x.zip"], io.io);
    expect(code).toBe(ExitCode.Ok);
    expect(seen.created).toEqual([{ kind: "export_all", missionIds: [MISSION_A, MISSION_B], types: ["Patient", "Condition"] }]);
  });

  test("a mission name that matches two missions stops with their ids (exit 2), before any job", async () => {
    const seen = exportRoutes({ missions: { Clinic: [{ id: MISSION_A, name: "Clinic" }, { id: MISSION_B, name: "Clinic" }] } });
    const io = newIo();
    expect(await run(["export", "all", "--mission", "Clinic"], io.io)).toBe(ExitCode.Usage);
    expect(io.stderr()).toContain(MISSION_A);
    expect(io.stderr()).toContain(MISSION_B);
    expect(seen.created).toEqual([]);
  });

  test("an unknown mission is not found (exit 4)", async () => {
    exportRoutes();
    const io = newIo();
    expect(await run(["export", "all", "--mission", "Nowhere"], io.io)).toBe(ExitCode.NotFound);
  });

  test("--types with an empty name is a usage error", async () => {
    exportRoutes();
    const io = newIo();
    expect(await run(["export", "all", "--types", "Patient,,"], io.io)).toBe(ExitCode.Usage);
  });

  test("a folder gets one owner-only NDJSON file per type", async () => {
    exportRoutes();
    const io = newIo();
    expect(await run(["export", "all", "--out", "exports/"], io.io)).toBe(ExitCode.Ok);
    const dir = join(work, "exports");
    expect(readdirSync(dir).sort()).toEqual(["Condition.ndjson", "Patient.ndjson"]);
    expect(readFileSync(join(dir, "Patient.ndjson"), "utf8")).toBe(FILES.Patient);
    expect(statSync(join(dir, "Patient.ndjson")).mode & 0o777).toBe(0o600);
  });

  test("--out - writes the zip to stdout when it isn't a terminal", async () => {
    exportRoutes();
    const io = newIo();
    expect(await run(["export", "all", "--out", "-"], io.io)).toBe(ExitCode.Ok);
    expect(unzip(Buffer.concat(stdoutBytes))).toEqual({ "Patient.ndjson": FILES.Patient, "Condition.ndjson": FILES.Condition });
    expect(io.stdout()).toBe("");
    expect(io.stderr()).toContain("Patient");
  });

  test("--out - on a terminal is refused unless --force (exit 2, no job made)", async () => {
    const seen = exportRoutes();
    let io = newIo({ stdoutTTY: true });
    expect(await run(["export", "all", "--out", "-"], io.io)).toBe(ExitCode.Usage);
    expect(io.stderr()).toContain("terminal");
    expect(seen.created).toEqual([]);
    io = newIo({ stdoutTTY: true });
    expect(await run(["export", "all", "--out", "-", "--force"], io.io)).toBe(ExitCode.Ok);
  });

  test("an existing file is refused before the export starts, and replaced with --force", async () => {
    const seen = exportRoutes();
    writeFileSync(join(work, "charts.zip"), "old");
    let io = newIo();
    expect(await run(["export", "all", "--out", "charts.zip"], io.io)).toBe(ExitCode.Usage);
    expect(seen.created).toEqual([]);
    expect(readFileSync(join(work, "charts.zip"), "utf8")).toBe("old");
    io = newIo();
    expect(await run(["export", "all", "--out", "charts.zip", "--force"], io.io)).toBe(ExitCode.Ok);
    expect(Object.keys(unzip(readFileSync(join(work, "charts.zip"))))).toEqual(["Patient.ndjson", "Condition.ndjson"]);
  });

  test("a download cut short fails (exit 1) and leaves no file", async () => {
    exportRoutes({ done: doneExport(FILES, { Patient: 5 }) });
    const io = newIo();
    expect(await run(["export", "all", "--out", "charts.zip"], io.io)).toBe(ExitCode.Failed);
    expect(io.stderr()).toContain("firstline jobs download job-1");
    expect(readdirSync(work)).toEqual([]);
  });

  test("a file that arrives empty is asked for again; still empty after 3 tries fails", async () => {
    exportRoutes();
    let calls = 0;
    fl.fake.on(`GET ${BASE}/job-1/files/Patient`, (req) => {
      if (!fl.bearerOk(req)) return json({ error: "Sign in first" }, 401);
      calls++;
      return new Response(calls === 1 ? "" : FILES.Patient, { headers: { "content-type": "application/fhir+ndjson" } });
    });
    let io = newIo();
    expect(await run(["export", "all", "--out", "charts.zip"], io.io)).toBe(ExitCode.Ok);
    expect(calls).toBe(2);
    expect(unzip(readFileSync(join(work, "charts.zip")))["Patient.ndjson"]).toBe(FILES.Patient);

    fl.fake.on(`GET ${BASE}/job-1/files/Patient`, () => new Response("", { headers: { "content-type": "application/fhir+ndjson" } }));
    io = newIo();
    expect(await run(["export", "all", "--out", "again.zip"], io.io)).toBe(ExitCode.Failed);
    expect(io.stderr()).toContain("0 lines arrived");
    expect(existsSync(join(work, "again.zip"))).toBe(false);
  });

  test("Ctrl-C during the download exits 130 and leaves no file", async () => {
    exportRoutes();
    fl.fake.on(`GET ${BASE}/job-1/files/Condition`, () => {
      t.abort.abort(new DOMException("Interrupted", "AbortError"));
      return new Response(FILES.Condition);
    });
    const io = newIo();
    expect(await run(["export", "all", "--out", "charts.zip"], io.io)).toBe(ExitCode.Interrupted);
    expect(io.stderr()).toContain("firstline jobs download job-1");
    expect(readdirSync(work)).toEqual([]);
  });

  test("a failed export exits 1 with its reason", async () => {
    exportRoutes({ done: job({ status: "failed", needsStep: false, error: "Object storage isn't set up" }) });
    const io = newIo();
    expect(await run(["export", "all", "--out", "charts.zip"], io.io)).toBe(ExitCode.Failed);
    expect(io.stderr()).toContain("Object storage isn't set up");
    expect(existsSync(join(work, "charts.zip"))).toBe(false);
  });

  test("another export running: exit 5, or --wait until it ends", async () => {
    const other = job({ id: "job-other", status: "running" });
    let seen = exportRoutes({ running: [[other]] });
    let io = newIo();
    expect(await run(["export", "all", "--out", "a.zip"], io.io)).toBe(ExitCode.WrongState);
    expect(io.stderr()).toContain("job-other");
    expect(seen.created).toEqual([]);

    seen = exportRoutes({ running: [[other], [other], [{ ...other, status: "done" }]] });
    io = newIo();
    expect(await run(["export", "all", "--out", "b.zip", "--wait"], io.io)).toBe(ExitCode.Ok);
    expect(seen.created.length).toBe(1);
    expect(io.sleeps.length).toBeGreaterThanOrEqual(2);
  });

  test("--wait gives up (exit 5) when the other job hasn't moved for 10 minutes", async () => {
    const other = job({ id: "job-stuck", status: "running", steps: 3 });
    const seen = exportRoutes({ running: [[other]] });
    const io = newIo();
    expect(await run(["export", "all", "--out", "c.zip", "--wait"], io.io)).toBe(ExitCode.WrongState);
    expect(io.stderr()).toContain("hasn't moved");
    expect(seen.created).toEqual([]);
    expect(io.sleeps.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(10 * 60 * 1000);
  });

  test("--json prints the job and the files written", async () => {
    exportRoutes();
    const io = newIo();
    expect(await run(["export", "all", "--out", "charts.zip", "--json"], io.io)).toBe(ExitCode.Ok);
    const r = JSON.parse(io.stdout()) as CliResult;
    expect(r.cli.files).toEqual([join(work, "charts.zip")]);
    expect(r.cli.jobId).toBe("job-1");
    expect((r.job as { status: string }).status).toBe("done");
    expect(r.data).toEqual({ files: [{ resourceType: "Patient", lines: 2 }, { resourceType: "Condition", lines: 1 }] });
  });
});

describe("firstline jobs download", () => {
  test("downloads a finished export again", async () => {
    exportRoutes();
    const io = newIo();
    expect(await run(["jobs", "download", "job-1", "--out", "again.zip"], io.io)).toBe(ExitCode.Ok);
    expect(Object.keys(unzip(readFileSync(join(work, "again.zip"))))).toEqual(["Patient.ndjson", "Condition.ndjson"]);
  });

  test("an export still running is the wrong state (exit 5)", async () => {
    exportRoutes({ done: job({ status: "running" }) });
    const io = newIo();
    expect(await run(["jobs", "download", "job-1"], io.io)).toBe(ExitCode.WrongState);
    expect(io.stderr()).toContain("firstline jobs watch job-1");
  });

  test("only an export has files (exit 2)", async () => {
    exportRoutes({ done: job({ kind: "import_file", status: "done" }) });
    const io = newIo();
    expect(await run(["jobs", "download", "job-1"], io.io)).toBe(ExitCode.Usage);
  });
});

describe("firstline export patient", () => {
  const bundle = '{"resourceType":"Bundle","type":"collection","entry":[]}';
  function bundleRoute() {
    const refs: string[] = [];
    fl.fake.on(`GET ${DX}/patients/000068/bundle`, (req) => {
      if (!fl.bearerOk(req)) return json({ error: "Sign in first" }, 401);
      refs.push("000068");
      return new Response(bundle, {
        headers: { "content-type": "application/fhir+json", "content-disposition": 'attachment; filename="firstline-patient-000068-fhir.json"' },
      });
    });
    return refs;
  }

  test("writes the chart's Bundle owner-only under the server's file name", async () => {
    const refs = bundleRoute();
    const io = newIo();
    expect(await run(["export", "patient", "000068"], io.io)).toBe(ExitCode.Ok);
    const path = join(work, "firstline-patient-000068-fhir.json");
    expect(readFileSync(path, "utf8")).toBe(bundle);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(refs).toEqual(["000068"]);
  });

  test("--out - writes to stdout, but not to a terminal without --force", async () => {
    bundleRoute();
    let io = newIo();
    expect(await run(["export", "patient", "000068", "--out", "-"], io.io)).toBe(ExitCode.Ok);
    expect(Buffer.concat(stdoutBytes).toString()).toBe(bundle);
    io = newIo({ stdoutTTY: true });
    expect(await run(["export", "patient", "000068", "--out", "-"], io.io)).toBe(ExitCode.Usage);
  });

  test("an unknown patient is not found (exit 4), and nothing is written", async () => {
    fl.fake.on(`GET ${DX}/patients/999999/bundle`, () => json({ error: "No such patient" }, 404));
    const io = newIo();
    expect(await run(["export", "patient", "999999"], io.io)).toBe(ExitCode.NotFound);
    expect(io.stderr()).toContain("No such patient");
    expect(readdirSync(work)).toEqual([]);
  });

  test("an existing file is refused without --force", async () => {
    bundleRoute();
    writeFileSync(join(work, "mine.json"), "old");
    const io = newIo();
    expect(await run(["export", "patient", "000068", "--out", "mine.json"], io.io)).toBe(ExitCode.Usage);
    expect(readFileSync(join(work, "mine.json"), "utf8")).toBe("old");
  });
});
