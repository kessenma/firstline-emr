// Phase 8 end-to-end check: the `firstline` command line, the built file run as an admin would
// run it, against two scratch Firstline stacks and the local test OpenEMR. Made-up data only.
//
//   BASE_URL=http://localhost:3485 DATABASE_URL=postgres://…/a \
//   BASE_URL_B=http://localhost:3486 DATABASE_URL_B=postgres://…/b \
//   E2E_SERVER_LOG=<A's dev log> E2E_SERVER_LOG_B=<B's dev log> \
//     bun scripts/openemr-test/e2e/phase-8.ts
//
// What it does, in order (the plan's Done-when, phase-8-cli.md):
// - pairs the CLI with server A through the admin route (key made by the seed admin, the code
//   given on stdin, never as an option): login, whoami, doctor; a used code is refused.
// - `export all --out x.zip` from A (the zip's lines equal the job's counts), `export patient`;
//   pairs with server B and imports x.zip there: a dry run (cancelled, nothing written), an
//   unattended run that stops at the possible duplicates (exit 10, one admin notice even when
//   handed over twice), `jobs watch --duplicates new` (the notice dismissed for every admin),
//   then `import undo` (B's tables as before). Both runs show in Past runs and the exchange log
//   as the admin's, "from the command line (<key name>)".
// - exit 5 (an export already running) and 130 (Ctrl-C while `jobs watch` waits on a job another
//   caller holds; the job is left as it was), then the job finished from the CLI; `jobs cancel`.
// - OpenEMR from the CLI on A: connect (trusting the certificate by fingerprint), test pull
//   (exit 9 until the clients are enabled), the two clients enabled with the harness SQL, test
//   send (exit 9 until signed in), sign-in (the CLI prints the link and waits; the browser step is
//   the harness's completeOpenEmrSignIn), recipe, an unattended pull with a possible duplicate
//   (exit 10, the job left for the web with one notice, cleared when the web admin decides),
//   readiness, send and a second send (unchanged).
// - automatic sending from the CLI: status, on (asks; --yes, --existing skip), missions <name>,
//   off; the document category shown, set and put back; disconnect (asks; --yes; status then
//   exit 6), then connect and sign in again so A stays connected for later steps and runs.
// - the web's "Leave for another admin" (the hand-over route with a signed-in admin, not a key):
//   on B, an import waiting on possible duplicates; the notice reaches the other admins only and
//   goes when the import is cancelled.
// - API clients from the CLI: a key without the `api-clients` scope is refused (403, exit 3); a key
//   with it adds a client from a public key made at run time (a private key file and an unconfirmed
//   --all-patients are refused before anything is sent), the client gets a token, list, edit
//   (types, bulk), revoke (asks; --yes; again says already revoked).
// - a key in its last week warns on every command (stderr and cli.warnings) and admins get one
//   notice; an expired key (expires_at moved by SQL), a revoked key and a key whose owner lost
//   admin rights each get exit 3 on their next command; `logout`.
// - every command runs with --json: its stdout parses as one object whose cli.exitCode is the
//   process exit code. At the end the servers' logs and every CLI output are searched for the
//   made-up patient names (none; the web's own labels are initials and a birth year) and `flc_`.
//
// Settings (environment):
//   BASE_URL / DATABASE_URL       server A (exports, OpenEMR) and its database.
//   BASE_URL_B / DATABASE_URL_B   server B (imports) and its database; seeded like A.
//   E2E_EMAIL / E2E_PASSWORD      the admin (mobile login; default the seed's demo admin).
//   E2E_SECOND_ADMIN              another admin, for the lost-admin key (default omar@demo…).
//   E2E_CLI                       the built CLI (default apps/cli/dist/firstline.mjs; built when
//                                 missing). E2E_NODE: the runtime for it (default node, else bun).
//   E2E_SERVER_LOG / E2E_SERVER_LOG_B   the servers' logs, searched at the end.
//   E2E_OPENEMR=0                 skip the OpenEMR steps (no test OpenEMR at hand).
//   E2E_OUT                       folder for CLI output and files (default under TMPDIR).
//
// The OpenEMR steps don't reset the shared test OpenEMR: A disconnects any earlier connection
// through the web route and connects again (new clients), and other workers may use the same
// OpenEMR at the same time. The OpenEMR seed's "Olena Kovalenko" is copied into A as a made-up
// chart so a pull has a possible duplicate; its links from an earlier run are removed first.
// The sent patients are named "Zzp8f…". Safe to run again on the same two databases. Prints one
// PASS/FAIL line per step and a total; exits 1 on failure.

import { SQL } from "bun";
import { X509Certificate } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { connect as tlsConnect } from "node:tls";
import { join } from "node:path";
import { FhirApiClient, makeKeyPair, privateJwk, publicJwks, signAssertion, type KeyPair } from "../../fhir-api-client/client";

const REPO = join(import.meta.dir, "..", "..", "..");
const BASE_A = (process.env.BASE_URL ?? "http://localhost:3485").replace(/\/$/, "");
const BASE_B = (process.env.BASE_URL_B ?? "http://localhost:3486").replace(/\/$/, "");
const DB_A = process.env.DATABASE_URL ?? "";
const DB_B = process.env.DATABASE_URL_B ?? "";
const EMAIL = process.env.E2E_EMAIL ?? "amira@demo.firstline.local";
const PASSWORD = process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD ?? "firstline-demo";
const SECOND_ADMIN = process.env.E2E_SECOND_ADMIN ?? "omar@demo.firstline.local";
const CLI = process.env.E2E_CLI ?? join(REPO, "apps/cli/dist/firstline.mjs");
const NODE = process.env.E2E_NODE ?? Bun.which("node") ?? process.execPath;
const LOG_A = process.env.E2E_SERVER_LOG ?? "";
const LOG_B = process.env.E2E_SERVER_LOG_B ?? "";
const OPENEMR = process.env.E2E_OPENEMR !== "0";
const OPENEMR_BASE = process.env.OPENEMR_TEST_BASE ?? "https://localhost:9380";
const JOBS = "/api/admin/data-exchange/jobs";
const CONN = "/api/admin/data-exchange/connection";
const KEYS = "/api/admin/data-exchange/cli-keys";

if (!DB_A || !DB_B) {
  console.log("FAIL  phase-8 needs DATABASE_URL and DATABASE_URL_B (two scratch stacks)");
  process.exit(1);
}
const sqlA = new SQL(DB_A);
const sqlB = new SQL(DB_B);
const run = Date.now().toString(36).replace(/\d/g, (d) => "abcdefghij"[Number(d)]);
const OUT = process.env.E2E_OUT ?? join(process.env.TMPDIR ?? "/tmp", `phase-8-${run}`);
mkdirSync(OUT, { recursive: true, mode: 0o700 });
const TRANSCRIPT = join(OUT, "cli-output.txt");
const logStart = (f: string) => (f && existsSync(f) ? statSync(f).size : 0);
const logStartA = logStart(LOG_A);
const logStartB = logStart(LOG_B);
let passed = 0;
let failed = 0;
const exitCodesSeen = new Set<number>();
const jsonCommands = new Set<string>();

// ---------- helpers ----------

class Check extends Error {}
function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Check(msg);
}
function eq<T>(actual: T, expected: T, what: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Check(`${what}: expected ${e}, got ${a}`);
}
function need<T>(value: T | null | undefined | "", what: string): T {
  if (value === null || value === undefined || value === "") throw new Check(`needs ${what} (an earlier step failed)`);
  return value as T;
}
async function step(name: string, fn: () => Promise<void>) {
  const t0 = performance.now();
  try {
    await fn();
    passed++;
    console.log(`PASS  ${name} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name} (${((performance.now() - t0) / 1000).toFixed(1)} s): ${err instanceof Error ? err.message : String(err)}`);
  }
}

interface ApiRes {
  status: number;
  json: any;
  headers: Headers;
}
async function call(base: string, method: string, path: string, auth: string, opts: { body?: unknown; cookie?: string; redirect?: RequestRedirect } = {}): Promise<ApiRes> {
  const headers: Record<string, string> = {};
  if (auth) headers.Authorization = `Bearer ${auth}`;
  if (opts.cookie) headers.Cookie = opts.cookie;
  let body: BodyInit | undefined;
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(path.startsWith("http") ? path : `${base}${path}`, { method, headers, body, redirect: opts.redirect ?? "follow" });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, headers: res.headers };
}
async function login(base: string, email: string): Promise<string> {
  const res = await call(base, "POST", "/api/auth/mobile-login", "", { body: { email, password: PASSWORD } });
  expect(res.status === 200 && res.json?.authToken, `mobile login for ${email} answered ${res.status}`);
  return res.json.authToken as string;
}

/** A key made in the admin route; its one-time code goes to a 0600 file (never printed). */
async function makeKey(base: string, adminToken: string, name: string, scopes: string[], days = 30): Promise<{ id: string; codeFile: string }> {
  const res = await call(base, "POST", KEYS, adminToken, { body: { name, scopes, expiresInDays: days } });
  eq(res.status, 201, `key "${name}" made (${res.json?.error ?? ""})`);
  const codeFile = join(OUT, `code-${res.json.key.id.slice(0, 8)}.txt`);
  writeFileSync(codeFile, `${res.json.code}\n`, { mode: 0o600 });
  return { id: res.json.key.id as string, codeFile };
}

interface CliRun {
  code: number;
  out: string;
  err: string;
  json: any;
}
/**
 * Runs the built CLI the way a cron job would: stdin not a terminal (the code file, or nothing),
 * a clean environment holding no server secret, its own config folder. With --json (the default)
 * stdout must be one object whose cli.exitCode is the process's exit code.
 */
async function cli(args: string[], o: { config: string; stdin?: string; json?: boolean; expect?: number } = { config: "" }): Promise<CliRun> {
  const json = o.json !== false;
  const argv = [...args, ...(json ? ["--json"] : [])];
  const proc = Bun.spawn([NODE, CLI, ...argv], {
    cwd: OUT,
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: OUT, FIRSTLINE_CONFIG: o.config, NO_COLOR: "1" },
    stdin: o.stdin ? Bun.file(o.stdin) : "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return finishRun(argv, out, err, code, json, o.expect);
}
function finishRun(argv: string[], out: string, err: string, code: number, json: boolean, want?: number): CliRun {
  appendFileSync(TRANSCRIPT, `$ firstline ${argv.join(" ")}\n${out}${err}[exit ${code}]\n\n`);
  exitCodesSeen.add(code);
  let parsed: any = null;
  if (json) {
    const text = out.trim();
    expect(text && !text.includes("\n"), `firstline ${argv[0]} --json printed ${text ? "more than one line" : "nothing"} on stdout`);
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Check(`firstline ${argv[0]} --json: stdout isn't JSON`);
    }
    eq(parsed?.cli?.exitCode, code, `firstline ${argv.slice(0, 2).join(" ")}: cli.exitCode vs the exit code`);
    jsonCommands.add(parsed.cli.command);
  }
  if (want !== undefined && code !== want) {
    const why = (parsed?.error ?? err.trim().split("\n").slice(-1)[0] ?? "").slice(0, 200);
    throw new Check(`firstline ${argv.slice(0, 3).join(" ")} exited ${code}, expected ${want}: ${why}`);
  }
  return { code, out, err, json: parsed };
}
/** Starts the CLI and returns it running (stderr read as it comes), for sign-in and Ctrl-C. */
function cliLive(args: string[], config: string) {
  const argv = [...args, "--json"];
  const proc = Bun.spawn([NODE, CLI, ...argv], {
    cwd: OUT,
    env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: OUT, FIRSTLINE_CONFIG: config, NO_COLOR: "1" },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  let err = "";
  const errDone = (async () => {
    const dec = new TextDecoder();
    for await (const chunk of proc.stderr as unknown as AsyncIterable<Uint8Array>) err += dec.decode(chunk);
  })();
  const outText = new Response(proc.stdout).text();
  return {
    proc,
    stderr: () => err,
    async waitFor(re: RegExp, ms: number): Promise<RegExpMatchArray> {
      const end = Date.now() + ms;
      for (;;) {
        const m = err.match(re);
        if (m) return m;
        if (Date.now() > end) throw new Check(`the CLI didn't print ${re} within ${ms / 1000} s`);
        await Bun.sleep(100);
      }
    },
    async finish(want?: number): Promise<CliRun> {
      const [out, code] = await Promise.all([outText, proc.exited]);
      await errDone;
      return finishRun(argv, out, err, code, true, want);
    },
  };
}
function cfgDir(name: string): string {
  const d = join(OUT, `cfg-${name}`);
  mkdirSync(d, { recursive: true, mode: 0o700 });
  return d;
}
const mode = (p: string) => statSync(p).mode & 0o777;

/**
 * Row counts of every table, minus the exchange bookkeeping an import or undo writes: jobs, links,
 * the log, keys, notices (with their deliveries and inbox rows) and the deletion records the FHIR
 * API lists after an undo (Phase 7).
 */
const BOOKKEEPING = new Set([
  "data_exchange_log", "fhir_jobs", "external_identifiers", "imported_practitioners", "fhir_deleted_resources",
  "cli_keys", "cli_tokens", "cli_assertions",
  "notifications", "user_notifications", "notification_recipients", "notification_deliveries", "user_messages",
]);
async function tableCounts(s: SQL): Promise<Record<string, number>> {
  const tables = await s`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`;
  const out: Record<string, number> = {};
  for (const { table_name } of tables) {
    if (BOOKKEEPING.has(table_name)) continue;
    const [{ n }] = await s.unsafe(`SELECT count(*)::int AS n FROM "${table_name}"`);
    out[table_name] = n;
  }
  return out;
}
function diffCounts(a: Record<string, number>, b: Record<string, number>): string[] {
  return Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]).map((k) => `${k} ${a[k]}→${b[k]}`);
}
/** Lines per file in a zip (unzip -Z1 / -p). */
function zipLines(path: string): Record<string, number> {
  const names = spawnSync("unzip", ["-Z1", path], { encoding: "utf8" }).stdout.split("\n").filter(Boolean);
  const out: Record<string, number> = {};
  for (const n of names) {
    const body = spawnSync("unzip", ["-p", path, n], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }).stdout;
    out[n] = body.split("\n").filter((l) => l.trim()).length;
  }
  return out;
}
function previewTotal(report: any): number {
  let n = 0;
  for (const t of Object.values<any>(report?.byType ?? {})) {
    n += (t.new ?? 0) + (t.matched ?? 0) + (t.possibleDuplicate ?? 0) + (t.changedHereKept ?? 0);
    for (const r of [...(t.skipped ?? []), ...(t.failed ?? [])]) n += Number(r.count ?? 0);
  }
  for (const v of Object.values<number>(report?.notTaken ?? {})) n += v;
  return n;
}
/**
 * The command line's notices for a source (a job's hand-over, a key's expiry; lib/cli/notices.ts
 * titles): how many, delivered to how many admins, and how many copies are still not dismissed.
 * Other notices with the same source (an import's summary) aren't counted.
 */
const CLI_NOTICE_TITLES = ["Import waiting for an admin", "Pull waiting for an admin", "Command-line key expires soon", "Command-line key expired"];
async function notices(s: SQL, sourceId: string): Promise<{ notices: number; open: number; delivered: number }> {
  const [r] = await s`
    WITH n AS (SELECT id FROM notifications WHERE source_id = ${sourceId} AND subject IN ${s(CLI_NOTICE_TITLES)})
    SELECT (SELECT count(*)::int FROM n) AS notices,
      (SELECT count(*)::int FROM user_notifications un WHERE un.notification_id IN (SELECT id FROM n)) AS delivered,
      (SELECT count(*)::int FROM user_notifications un WHERE un.notification_id IN (SELECT id FROM n) AND un.dismissed = false) AS open`;
  return r as { notices: number; open: number; delivered: number };
}
/** Steps a job through the web route until one of `until`. */
async function webStepUntil(base: string, token: string, id: string, until: string[]): Promise<any> {
  for (let i = 0; i < 600; i++) {
    const res = await call(base, "POST", `${JOBS}/${id}/step`, token);
    eq(res.status, 200, "web step");
    const job = res.json.job;
    if (until.includes(job.status)) return job;
    if (["failed", "cancelled", "undone", "done"].includes(job.status)) throw new Check(`job ended as ${job.status}`);
    const retry = Number(res.headers.get("Retry-After") ?? 0);
    if (retry > 0) await Bun.sleep(Math.min(retry, 3) * 1000);
  }
  throw new Check("job didn't settle");
}
/** The job as Past runs lists it (the web admin's GET /jobs). */
async function pastRun(base: string, token: string, id: string): Promise<any> {
  const res = await call(base, "GET", `${JOBS}?limit=50`, token);
  eq(res.status, 200, "GET /jobs");
  return need((res.json.jobs as any[]).find((j) => j.id === id), `job ${id} in Past runs`);
}
async function logRows(s: SQL, jobId: string): Promise<Array<{ action: string; cli_key_id: string | null; user_id: string | null }>> {
  return (await s`SELECT action, cli_key_id, user_id FROM data_exchange_log WHERE job_id = ${jobId} ORDER BY created_at`) as any;
}
function liveFingerprint(url: string): Promise<string> {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const sock = tlsConnect({ host: u.hostname, port: Number(u.port || 443), servername: u.hostname, rejectUnauthorized: false }, () => {
      const raw = sock.getPeerCertificate(false)?.raw;
      sock.end();
      raw ? resolve(new X509Certificate(raw).fingerprint256) : reject(new Error("no certificate"));
    });
    sock.on("error", reject);
  });
}
/** OpenEMR's two new API clients enabled with the harness SQL (as an admin does in OpenEMR). */
async function enableClients(c: any): Promise<void> {
  const { db: oeDb, sqlString } = await import("../lib");
  const ids = [c.pull.clientId, c.send.clientId].map(sqlString).join(", ");
  oeDb(`UPDATE oauth_clients SET is_enabled = 1 WHERE client_id IN (${ids})`);
  eq(oeDb(`SELECT is_enabled FROM oauth_clients WHERE client_id IN (${ids})`).map((r) => r[0]), ["1", "1"], "enabled in OpenEMR");
}
/** `openemr sign-in` on A: the CLI prints the link and waits; the browser part is the harness's. */
async function signInFromCli(): Promise<CliRun> {
  const live = cliLive(["openemr", "sign-in"], cfgA);
  const [link] = await live.waitFor(/https?:\/\/\S+\/connection\/sign-in/, 30_000);
  eq(new URL(link).origin, BASE_A, "the link is on the Firstline server");
  const start = await call(BASE_A, "GET", link, tokA, { redirect: "manual" });
  eq(start.status, 302, "sign-in link");
  const authorizeUrl = start.headers.get("location") ?? "";
  const cookie = (start.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).find((c) => c.startsWith("fl_openemr_signin="));
  expect(cookie, "sign-in cookie");
  const { completeOpenEmrSignIn } = await import("../p3-sign-in");
  const back = new URL(await completeOpenEmrSignIn(authorizeUrl, new URL(authorizeUrl).searchParams.get("redirect_uri") ?? ""));
  const done = await call(BASE_A, "GET", `${CONN}/callback${back.search}`, tokA, { cookie, redirect: "manual" });
  expect((done.headers.get("location") ?? "").includes("signedIn=1"), "callback signed in");
  const r = await live.finish(0);
  eq(r.json.data.connection.send.signedIn, true, "signed in (CLI's answer)");
  return r;
}
/** data_exchange_log rows of one action written with a key since a time (DB clock). */
async function keyLogRows(s: SQL, action: string, keyId: string, since: Date): Promise<number> {
  const [{ n }] = await s`SELECT count(*)::int AS n FROM data_exchange_log WHERE action = ${action} AND cli_key_id = ${keyId} AND created_at >= ${since}`;
  return n as number;
}
async function dbNow(s: SQL): Promise<Date> {
  const [r] = await s`SELECT clock_timestamp() AS t`;
  return new Date(r.t);
}

// ---------- state ----------

let tokA = "";
let tokB = "";
let adminA = "";
let adminB = "";
const cfgA = cfgDir("a");
const cfgB = cfgDir("b");
const keyA = { id: "", name: `Zz p8f A ${run}` };
const keyB = { id: "", name: `Zz p8f B ${run}` };
let usedCode = "";
const zipA = join(OUT, "charts-a.zip");
let exportJob = "";
let exportCounts: Record<string, number> = {};
let importJob = "";
let bBefore: Record<string, number> = {};
let bPatientsBefore = 0;
let heldJob = "";
const made = { mission: "", missionName: `Zz p8f mission ${run}`, a: `Zzp8f${run}a`, b: `Zzp8f${run}b`, last: "Zzp8f Testperson" };
const DUP_ID = "b8f0b8f0-0000-4000-8000-0000000000d1";
let connection: any = null;
let pullJob = "";

// ---------- steps ----------

await step("the built CLI: --help lists every command; the servers' contract matches", async () => {
  if (!existsSync(CLI)) {
    const b = spawnSync("bun", ["run", "build"], { cwd: join(REPO, "apps/cli"), encoding: "utf8" });
    eq(b.status, 0, "apps/cli build");
  }
  const help = await cli(["--help"], { config: cfgA, json: false, expect: 0 });
  for (const c of ["login", "logout", "whoami", "doctor", "export patient", "export all", "import undo", "jobs watch", "jobs download", "jobs cancel", "openemr pull", "openemr send", "openemr recipe", "openemr disconnect", "openemr document-category", "openemr auto-send on", "openemr auto-send missions", "api-clients add", "api-clients revoke"]) {
    expect(help.out.includes(`  ${c} `), `--help lacks ${c}`);
  }
  const v = await cli(["--version"], { config: cfgA, json: false, expect: 0 });
  const contract = need(v.out.match(/contract ([\d.]+)/)?.[1], "the contract in --version");
  for (const base of [BASE_A, BASE_B]) {
    const info = await call(base, "GET", "/api/cli/info", "");
    eq(info.status, 200, `${base} /api/cli/info`);
    eq(info.json.contract, contract, "contract");
  }
});

await step("admins sign in on A and B (mobile login), no CLI key needed for that", async () => {
  tokA = await login(BASE_A, EMAIL);
  tokB = await login(BASE_B, EMAIL);
  [{ id: adminA }] = await sqlA`SELECT id FROM users WHERE email = ${EMAIL}`;
  [{ id: adminB }] = await sqlB`SELECT id FROM users WHERE email = ${EMAIL}`;
});

await step("clean start: jobs an earlier run left unfinished are cancelled (web route)", async () => {
  let n = 0;
  for (const [base, tok] of [[BASE_A, tokA], [BASE_B, tokB]] as const) {
    const list = await call(base, "GET", `${JOBS}?limit=50`, tok);
    eq(list.status, 200, "GET /jobs");
    for (const j of list.json.jobs as any[]) {
      if (j.kind === "api_export" || !["queued", "running", "awaiting_confirmation"].includes(j.status)) continue;
      eq((await call(base, "POST", `${JOBS}/${j.id}/cancel`, tok)).status, 200, `cancel ${j.kind} ${j.id}`);
      n++;
    }
  }
  console.log(`      ${n} cancelled`);
});

await step("pair with A: key made in the admin route, code on stdin; config owner-only; whoami", async () => {
  const k = await makeKey(BASE_A, tokA, keyA.name, ["export", "import", "openemr"]);
  keyA.id = k.id;
  usedCode = k.codeFile;
  const r = await cli(["login", BASE_A], { config: cfgA, stdin: k.codeFile, expect: 0 });
  eq(r.json.data?.keyId ?? r.json.data?.key?.id ?? k.id, k.id, "paired key");
  eq(mode(cfgA), 0o700, "config folder mode");
  const files = readdirSync(cfgA).filter((f) => f.endsWith(".json"));
  eq(files.length, 1, "one config file");
  eq(mode(join(cfgA, files[0])), 0o600, "config file mode");
  const [row] = await sqlA`SELECT paired_at, public_jwk, pair_handle FROM cli_keys WHERE id = ${k.id}`;
  expect(row.paired_at && row.public_jwk && !row.pair_handle, "key row paired, code cleared");
  const w = await cli(["whoami"], { config: cfgA, expect: 0 });
  eq([w.json.data.key.name, [...w.json.data.key.scopes].sort(), w.json.data.key.userId], [keyA.name, ["export", "import", "openemr"], adminA], "whoami key");
  expect(w.json.data.key.lastUsedAt && w.json.data.key.lastCliVersion, "last used time and CLI version recorded");
});

await step("the used pairing code is refused (exit 3); doctor on A is all green", async () => {
  await cli(["login", BASE_A], { config: cfgDir("reuse"), stdin: need(usedCode, "a code"), expect: 3 });
  const d = await cli(["doctor"], { config: cfgA, expect: 0 });
  expect(!/✗|FAIL/.test(d.err + d.out), "doctor shows a red line");
});

await step("export all --out x.zip from A: owner-only zip, lines equal the job's counts", async () => {
  const r = await cli(["export", "all", "--out", zipA], { config: cfgA, expect: 0 });
  exportJob = need(r.json.cli.jobId, "the job id");
  eq(r.json.job.status, "done", "job status");
  expect(r.err.includes(`Job ${exportJob}`), "the job id is printed on stderr");
  eq(r.json.cli.files.map((f: string) => f.replace(/^.*\//, "")), ["charts-a.zip"], "cli.files");
  eq(mode(zipA), 0o600, "zip mode");
  const lines = zipLines(zipA);
  const byType = Object.fromEntries(Object.entries(lines).map(([n, c]) => [n.replace(/\.ndjson$/, ""), c]));
  exportCounts = r.json.job.counts;
  for (const [t, c] of Object.entries(exportCounts)) eq(byType[t] ?? 0, c, `${t} lines in the zip`);
  expect((byType.Patient ?? 0) > 0, "patients in the zip");
  console.log(`      ${Object.values(lines).reduce((a, b) => a + b, 0)} lines in ${Object.keys(lines).length} files`);
  const again = await cli(["export", "all", "--out", zipA], { config: cfgA, expect: 2 });
  expect(/exists|--force/.test(again.json.error ?? ""), "an existing file isn't overwritten");
});

await step("export patient <record no.> --out p.json: one chart's Bundle", async () => {
  const [{ mrn }] = await sqlA`SELECT min(mrn)::int AS mrn FROM patients`;
  const file = join(OUT, "patient.json");
  const r = await cli(["export", "patient", String(mrn).padStart(6, "0"), "--out", file], { config: cfgA, expect: 0 });
  eq(r.json.cli.files.length, 1, "one file");
  const b = JSON.parse(readFileSync(file, "utf8"));
  eq([b.resourceType, b.type], ["Bundle", "collection"], "bundle");
  eq(mode(file), 0o600, "file mode");
  await cli(["export", "patient", "999999"], { config: cfgA, expect: 4 });
});

await step("Past runs on A: the export is the admin's, from the command line (key); log rows carry the key", async () => {
  const j = await pastRun(BASE_A, tokA, need(exportJob, "the export"));
  eq([j.createdById, j.commandLine?.keyName], [adminA, keyA.name], "creator and command-line key");
  const rows = await logRows(sqlA, exportJob);
  expect(rows.length > 0, "log rows for the export");
  expect(rows.every((r) => r.cli_key_id === keyA.id && r.user_id === adminA), `log rows: ${JSON.stringify(rows.map((r) => [r.action, !!r.cli_key_id]))}`);
});

await step("pair with B (import only); import --dry-run: preview counts = the zip's lines, job cancelled", async () => {
  const k = await makeKey(BASE_B, tokB, keyB.name, ["import"]);
  keyB.id = k.id;
  await cli(["login", BASE_B], { config: cfgB, stdin: k.codeFile, expect: 0 });
  bBefore = await tableCounts(sqlB);
  bPatientsBefore = bBefore.patients;
  const r = await cli(["import", need(existsSync(zipA) ? zipA : "", "the zip"), "--dry-run"], { config: cfgB, expect: 0 });
  eq(r.json.job.status, "cancelled", "dry-run job");
  const total = Object.values(zipLines(zipA)).reduce((a, b) => a + b, 0);
  eq(previewTotal(r.json.job.report), total, "preview total vs lines in the zip");
  eq(diffCounts(bBefore, await tableCounts(sqlB)), [], "B's tables after a dry run");
  await cli(["export", "all", "--out", join(OUT, "nope.zip")], { config: cfgB, expect: 3 });
});

await step("unattended import with possible duplicates: exit 10, one admin notice (also handed over twice)", async () => {
  const r = await cli(["import", zipA], { config: cfgB, expect: 10 });
  importJob = need(r.json.cli.jobId, "the job id");
  eq(r.json.job.status, "awaiting_confirmation", "job waits");
  const dups = r.json.job.report?.possibleDuplicates?.length ?? 0;
  expect(dups > 0, "possible duplicates in the preview");
  expect(/possible duplicate.*Data exchange/.test(r.err), "stderr says an admin decides");
  const [row] = await sqlB`SELECT status, admin_notice_at FROM fhir_jobs WHERE id = ${importJob}`;
  expect(row.status === "awaiting_confirmation" && row.admin_notice_at, "admin_notice_at set");
  const n1 = await notices(sqlB, importJob);
  const [{ admins }] = await sqlB`SELECT count(*)::int AS admins FROM admins`;
  eq([n1.notices, n1.delivered, n1.open], [1, admins, admins], "one notice to every admin");
  const again = await cli(["jobs", "watch", importJob], { config: cfgB, expect: 10 });
  eq(again.json.job.status, "awaiting_confirmation", "still waiting");
  eq((await notices(sqlB, importJob)).notices, 1, "still one notice after the second hand-over");
  eq(diffCounts(bBefore, await tableCounts(sqlB)), [], "nothing written while waiting");
  console.log(`      ${dups} possible duplicate(s); notice to ${admins} admins`);
});

await step("jobs watch --duplicates new: applied; the notice dismissed for every admin; Past runs and log", async () => {
  const r = await cli(["jobs", "watch", need(importJob, "the import"), "--duplicates", "new"], { config: cfgB, expect: 0 });
  eq(r.json.job.status, "done", "import done");
  const n = await notices(sqlB, importJob);
  eq(n.open, 0, "notices left open");
  const [{ patients }] = await sqlB`SELECT count(*)::int AS patients FROM patients`;
  eq(patients - bPatientsBefore, exportCounts.Patient, "new patients on B");
  const j = await pastRun(BASE_B, tokB, importJob);
  eq([j.createdById, j.commandLine?.keyName, j.status], [adminB, keyB.name, "done"], "Past runs row");
  const rows = await logRows(sqlB, importJob);
  expect(rows.length > 0 && rows.every((x) => x.cli_key_id === keyB.id && x.user_id === adminB), "log rows carry the key and the admin");
  const show = await cli(["jobs", "show", importJob], { config: cfgB, expect: 0 });
  eq(show.json.job.id, importJob, "jobs show");
  const list = await cli(["jobs", "--kind", "import_file"], { config: cfgB, expect: 0 });
  expect(list.json.jobs.some((x: any) => x.id === importJob), "jobs lists it");
});

await step("import undo --yes: B's tables back to before (only exchange bookkeeping differs)", async () => {
  const r = await cli(["import", "undo", need(importJob, "the import"), "--yes"], { config: cfgB, expect: 0 });
  eq(r.json.job.status, "undone", "job undone");
  eq(diffCounts(bBefore, await tableCounts(sqlB)), [], "B's tables after undo");
});

await step("exit 5: an export another caller holds is running; exit 130: Ctrl-C leaves it as it was", async () => {
  const web = await call(BASE_A, "POST", JOBS, tokA, { body: { kind: "export_all" } });
  eq(web.status, 201, "web export job");
  heldJob = web.json.job.id;
  // As if an open admin page held the step lock for a while.
  await sqlA`UPDATE fhir_jobs SET locked_until = now() + interval '1 hour' WHERE id = ${heldJob}`;
  const five = await cli(["export", "all", "--out", join(OUT, "second.zip")], { config: cfgA, expect: 5 });
  expect(!existsSync(join(OUT, "second.zip")), "no file written");
  expect(/running/.test(five.json.error ?? ""), "says a job is running");
  const [before] = await sqlA`SELECT status, steps, counts::text AS counts FROM fhir_jobs WHERE id = ${heldJob}`;
  const live = cliLive(["jobs", "watch", heldJob], cfgA);
  await live.waitFor(new RegExp(`Job ${heldJob}`), 30_000);
  await Bun.sleep(2000);
  live.proc.kill("SIGINT");
  const r = await live.finish(130);
  eq(r.json.error, "Interrupted", "json error");
  expect(/left as it was/.test(r.err), "stderr says the job is left");
  const [after] = await sqlA`SELECT status, steps, counts::text AS counts FROM fhir_jobs WHERE id = ${heldJob}`;
  eq(after, before, "the job after Ctrl-C");
});

await step("the held job finishes from the CLI (jobs watch), downloads (jobs download); jobs cancel", async () => {
  await sqlA`UPDATE fhir_jobs SET locked_until = NULL WHERE id = ${need(heldJob, "the held job")}`;
  const w = await cli(["jobs", "watch", heldJob], { config: cfgA, expect: 0 });
  eq(w.json.job.status, "done", "watched to the end");
  const dir = join(OUT, "held");
  mkdirSync(dir, { mode: 0o700 });
  const d = await cli(["jobs", "download", heldJob, "--out", `${dir}/`], { config: cfgA, expect: 0 });
  expect(d.json.cli.files.length >= 1, "files downloaded");
  const other = await call(BASE_A, "POST", JOBS, tokA, { body: { kind: "export_all" } });
  eq(other.status, 201, "another web export");
  const c = await cli(["jobs", "cancel", other.json.job.id, "--yes"], { config: cfgA, expect: 0 });
  eq(c.json.job.status, "cancelled", "cancelled");
});

if (OPENEMR) {
  await step("OpenEMR: status with nothing connected (exit 6); connect trusting the certificate by fingerprint", async () => {
    const existing = await call(BASE_A, "GET", CONN, tokA);
    if (existing.json?.connection) {
      const gone = await call(BASE_A, "DELETE", CONN, tokA);
      expect([200, 204].includes(gone.status), `disconnecting the earlier run's connection (web only) answered ${gone.status}`);
    }
    await cli(["openemr", "status"], { config: cfgA, expect: 6 });
    const fp = await liveFingerprint(OPENEMR_BASE);
    // Not interactive: a trusted certificate needs its fingerprint given (never taken blindly).
    await cli(["openemr", "connect", OPENEMR_BASE, "--trust-certificate"], { config: cfgA, expect: 2 });
    await cli(["openemr", "connect", OPENEMR_BASE, "--trust-certificate", "--fingerprint", `sha256:${fp}`], { config: cfgA, expect: 0 });
    const st = await cli(["openemr", "status"], { config: cfgA, expect: 0 });
    connection = st.json.data.connection;
    expect(String(connection.baseUrl).startsWith(OPENEMR_BASE), `connected address ${connection.baseUrl}`);
    expect(connection.pull?.clientId && connection.send?.clientId, "both clients registered");
  });

  await step("test pull exits 9 until the clients are enabled (harness SQL); test send 9 until signed in", async () => {
    need(connection, "a connection");
    const t1 = await cli(["openemr", "test", "pull"], { config: cfgA, expect: 9 });
    expect(t1.json.error, "the reason is given");
    await enableClients(connection);
    await cli(["openemr", "test", "pull"], { config: cfgA, expect: 0 });
    await cli(["openemr", "test", "send"], { config: cfgA, expect: 9 });
  });

  await step("sign-in: the CLI prints the link and waits; the browser step (harness); test send 0", async () => {
    need(connection, "a connection");
    await signInFromCli();
    await cli(["openemr", "test", "send"], { config: cfgA, expect: 0 });
  });

  await step("recipe --json: the Docker lines name the connected OpenEMR", async () => {
    const r = await cli(["openemr", "recipe"], { config: cfgA, expect: 0 });
    const text = JSON.stringify(r.json.data);
    for (const s of ["OPENEMR_SETTING_rest_api", "OPENEMR_SETTING_rest_fhir_api", "OPENEMR_SETTING_rest_system_scopes_api", `OPENEMR_SETTING_site_addr_oath`, OPENEMR_BASE]) {
      expect(text.includes(s), `recipe lacks ${s}`);
    }
  });

  await step("made-up charts on A: a mission with two Zzp8f patients, and a copy of OpenEMR's Olena (duplicate)", async () => {
    const [m] = await sqlA`
      INSERT INTO missions SELECT (jsonb_populate_record(NULL::missions, to_jsonb(m) || jsonb_build_object(
        'id', gen_random_uuid(), 'name', ${made.missionName}::text))).*
      FROM missions m ORDER BY created_at LIMIT 1 RETURNING id`;
    made.mission = m.id;
    for (const [first, gender] of [[made.a, "Female"], [made.b, "Male"]]) {
      const [{ n }] = await sqlA`SELECT coalesce(max(mrn), 900000)::int + 1 AS n FROM patients WHERE mrn >= 900000`;
      await sqlA`
        INSERT INTO patients SELECT (jsonb_populate_record(NULL::patients, to_jsonb(p) || jsonb_build_object(
          'id', gen_random_uuid(), 'first_name', ${first}::text, 'last_name', ${made.last}::text, 'mrn', ${n}::int,
          'gender', ${gender}::text, 'phone', NULL, 'email', NULL, 'telegram_chat_id', NULL, 'telegram_access_hash', NULL,
          'care_team', '[]'::jsonb, 'mission_id', ${made.mission}::uuid))).*
        FROM patients p WHERE p.mrn < 900000 ORDER BY p.mrn LIMIT 1`;
    }
    // The duplicate: OpenEMR's seed patient FLT-0003 (made-up), as a Firstline chart. Links an
    // earlier run made for it are removed, so the next pull sees OpenEMR's copy as new again.
    await sqlA`DELETE FROM external_identifiers WHERE local_id = ${DUP_ID}`;
    const [have] = await sqlA`SELECT count(*)::int AS n FROM patients WHERE id = ${DUP_ID}`;
    if (!have.n) {
      await sqlA`
        INSERT INTO patients SELECT (jsonb_populate_record(NULL::patients, to_jsonb(p) || jsonb_build_object(
          'id', ${DUP_ID}::uuid, 'first_name', 'Olena', 'last_name', 'Kovalenko', 'mrn', 899001,
          'gender', 'Female', 'dob', '1990-11-23 00:00:00-05', 'phone', NULL, 'email', NULL, 'telegram_chat_id', NULL,
          'telegram_access_hash', NULL, 'care_team', '[]'::jsonb))).*
        FROM patients p WHERE p.mrn < 899000 ORDER BY p.mrn LIMIT 1`;
    }
  });

  await step("unattended openemr pull with a possible duplicate: exit 10, the job left with one notice", async () => {
    const r = await cli(["openemr", "pull"], { config: cfgA, expect: 10 });
    pullJob = need(r.json.cli.jobId, "the pull job");
    eq(r.json.job.status, "awaiting_confirmation", "pull waits");
    const dups = r.json.job.report?.possibleDuplicates ?? [];
    expect(dups.some((d: any) => d.existingPatientId === DUP_ID), "the made-up chart is among the possible duplicates");
    const n = await notices(sqlA, pullJob);
    eq(n.notices, 1, "one notice");
    expect(n.open >= 1, "the notice is open");
    const j = await pastRun(BASE_A, tokA, pullJob);
    eq([j.status, j.commandLine?.keyName], ["awaiting_confirmation", keyA.name], "Past runs row");
    console.log(`      ${dups.length} possible duplicate(s)`);
  });

  await step("the web admin decides (merge) and finishes the pull; the notice cleared for every admin", async () => {
    const job = (await call(BASE_A, "GET", `${JOBS}/${need(pullJob, "the pull")}`, tokA)).json.job;
    const decisions = (job.report.possibleDuplicates as any[]).map((d) => ({ incomingKey: d.incomingKey, decision: d.existingPatientId === DUP_ID ? "merge" : "new" }));
    const conf = await call(BASE_A, "POST", `${JOBS}/${pullJob}/confirm`, tokA, { body: { decisions } });
    eq(conf.status, 200, `confirm (${conf.json?.error ?? ""})`);
    const done = await webStepUntil(BASE_A, tokA, pullJob, ["done"]);
    eq(done.status, "done", "pull done");
    eq((await notices(sqlA, pullJob)).open, 0, "open notices");
    const [{ n }] = await sqlA`SELECT count(*)::int AS n FROM external_identifiers WHERE local_id = ${DUP_ID}`;
    expect(n >= 1, "the made-up chart is linked to OpenEMR's patient");
    const rows = await logRows(sqlA, pullJob);
    expect(rows.some((x) => x.cli_key_id === keyA.id), "the pull's log rows carry the key");
  });

  await step("openemr readiness and send --mission (by name): both created in OpenEMR; send again: unchanged", async () => {
    const rd = await cli(["openemr", "readiness", "--mission", made.missionName], { config: cfgA, expect: 0 });
    expect(JSON.stringify(rd.json.data).length > 2, "readiness data");
    const s1 = await cli(["openemr", "send", "--mission", made.missionName, "--yes"], { config: cfgA, expect: 0 });
    eq(s1.json.job.status, "done", "send done");
    const pts = (s1.json.job.report.send as any[]).map((p) => p.items.find((i: any) => i.kind === "patient")?.outcome);
    eq(pts, ["created", "created"], "patients created");
    const { db: oeDb, sqlString } = await import("../lib");
    const there = oeDb(`SELECT count(*) FROM patient_data WHERE fname IN (${[made.a, made.b].map(sqlString).join(", ")})`);
    eq(there[0]?.[0], "2", "patients in OpenEMR");
    const s2 = await cli(["openemr", "send", "--mission", made.missionName, "--yes"], { config: cfgA, expect: 0 });
    const outcomes = new Set((s2.json.job.report.send as any[]).flatMap((p) => p.items.map((i: any) => i.outcome)));
    expect([...outcomes].every((o) => o === "unchanged" || o === "not_sent"), `second send outcomes: ${[...outcomes].join(",")}`);
    const j = await pastRun(BASE_A, tokA, s1.json.job.id);
    eq([j.kind, j.commandLine?.keyName], ["send", keyA.name], "send in Past runs");
    const st = await cli(["openemr", "status"], { config: cfgA, expect: 0 });
    expect(st.json.data.connection.lastSendAt || st.json.data.connection.send, "status after");
  });

  await step("a second pull right after (nothing waiting): exit 0, from the command line", async () => {
    const r = await cli(["openemr", "pull", "--yes"], { config: cfgA, expect: 0 });
    eq(r.json.job.status, "done", "pull done");
  });

  await step("auto-send: status off; on asks (exit 2 without --yes); on --yes --existing skip; missions; off", async () => {
    need(connection, "a connection");
    const t0 = await dbNow(sqlA);
    const autoRow = async () => (await sqlA`SELECT mode, mission_ids, start_choice FROM fhir_auto_send a JOIN fhir_connections c ON c.id = a.connection_id`)[0] ?? null;
    const s0 = await cli(["openemr", "auto-send", "status"], { config: cfgA, expect: 0 });
    eq([s0.json.data.mode, s0.json.data.state, s0.json.data.connected], ["off", "off", true], "status of a fresh connection");
    const asked = await cli(["openemr", "auto-send", "on"], { config: cfgA, expect: 2 });
    expect(/--yes/.test(asked.json.error ?? ""), `no-terminal answer: ${asked.json.error}`);
    eq((await autoRow())?.mode ?? "off", "off", "mode after the unconfirmed on");
    const on = await cli(["openemr", "auto-send", "on", "--yes", "--existing", "skip"], { config: cfgA, expect: 0 });
    eq([on.json.data.mode, on.json.data.startChoice, on.json.data.startedJobId], ["all", "changes_only", null], "on --existing skip");
    eq(await autoRow(), { mode: "all", mission_ids: [], start_choice: "changes_only" }, "fhir_auto_send after on");
    const ms = await cli(["openemr", "auto-send", "missions", made.missionName, "--yes"], { config: cfgA, expect: 0 });
    eq([ms.json.data.mode, ms.json.data.missionIds], ["missions", [made.mission]], "missions by name");
    const st = await cli(["openemr", "auto-send", "status"], { config: cfgA, expect: 0 });
    eq([st.json.data.mode, st.json.data.missionIds, st.json.data.state], ["missions", [made.mission], "on"], "status while on");
    const off = await cli(["openemr", "auto-send", "off"], { config: cfgA, expect: 0 });
    eq(off.json.data.mode, "off", "off");
    eq((await autoRow())?.mode, "off", "fhir_auto_send after off");
    const again = await cli(["openemr", "auto-send", "off"], { config: cfgA, expect: 0 });
    expect(/already off/.test(again.err + again.out) || again.json.data.mode === "off", "off twice");
    const n = await keyLogRows(sqlA, "auto_send", keyA.id, t0);
    expect(n >= 3, `${n} auto_send log rows carry the key (on, start answer, missions, off)`);
  });

  await step("document-category: shown, set (saved on the connection, logged with the key), put back", async () => {
    need(connection, "a connection");
    const t0 = await dbNow(sqlA);
    const [{ document_category: before }] = await sqlA`SELECT document_category FROM fhir_connections`;
    const show = await cli(["openemr", "document-category"], { config: cfgA, expect: 0 });
    eq(show.json.data.documentCategory, before, "shown category");
    const name = `zz_p8_notes_${run}`;
    const set = await cli(["openemr", "document-category", name], { config: cfgA, expect: 0 });
    eq(set.json.data.documentCategory, name, "saved category (CLI)");
    eq((await sqlA`SELECT document_category FROM fhir_connections`)[0].document_category, name, "saved category (DB)");
    await cli(["openemr", "document-category", before], { config: cfgA, expect: 0 });
    eq((await sqlA`SELECT document_category FROM fhir_connections`)[0].document_category, before, "put back");
    const n = await keyLogRows(sqlA, "connection_update", keyA.id, t0);
    expect(n >= 2, `${n} connection_update log rows carry the key`);
  });

  await step("disconnect asks (exit 2 without --yes); --yes: gone, status exit 6, auto-send on exit 6", async () => {
    need(connection, "a connection");
    const t0 = await dbNow(sqlA);
    await cli(["openemr", "disconnect"], { config: cfgA, expect: 2 });
    eq((await sqlA`SELECT count(*)::int AS n FROM fhir_connections`)[0].n, 1, "still connected after the unconfirmed disconnect");
    const d = await cli(["openemr", "disconnect", "--yes"], { config: cfgA, expect: 0 });
    expect(String(d.json.data.disconnected).startsWith(OPENEMR_BASE), `disconnected ${d.json.data.disconnected}`);
    eq((await sqlA`SELECT count(*)::int AS n FROM fhir_connections`)[0].n, 0, "connection rows");
    await cli(["openemr", "status"], { config: cfgA, expect: 6 });
    await cli(["openemr", "auto-send", "on", "--yes"], { config: cfgA, expect: 6 });
    eq(await keyLogRows(sqlA, "disconnect", keyA.id, t0), 1, "disconnect log row with the key");
    connection = null;
  });

  await step("connect again (fingerprint), clients enabled, sign-in: A stays connected for later runs", async () => {
    const fp = await liveFingerprint(OPENEMR_BASE);
    await cli(["openemr", "connect", OPENEMR_BASE, "--trust-certificate", "--fingerprint", `sha256:${fp}`], { config: cfgA, expect: 0 });
    const st = await cli(["openemr", "status"], { config: cfgA, expect: 0 });
    connection = st.json.data.connection;
    await enableClients(connection);
    await signInFromCli();
    await cli(["openemr", "test", "pull"], { config: cfgA, expect: 0 });
    await cli(["openemr", "test", "send"], { config: cfgA, expect: 0 });
  });
}

await step("web \"Leave for another admin\" (hand-over route, signed-in admin): notice to the others only; cancel dismisses", async () => {
  // A web admin's import on B waiting on possible duplicates (the zip's charts are B's seed too).
  const form = new FormData();
  form.append("kind", "import_file");
  form.append("file", new Blob([readFileSync(need(existsSync(zipA) ? zipA : "", "the zip"))]), "charts-a.zip");
  const res = await fetch(`${BASE_B}${JOBS}`, { method: "POST", headers: { Authorization: `Bearer ${tokB}` }, body: form });
  const created = (await res.json()) as any;
  eq(res.status, 201, `web import (${created?.error ?? ""})`);
  const id = created.job.id as string;
  const waiting = await webStepUntil(BASE_B, tokB, id, ["awaiting_confirmation"]);
  expect((waiting.report?.possibleDuplicates?.length ?? 0) > 0, "possible duplicates in the preview");
  const h1 = await call(BASE_B, "POST", `${JOBS}/${id}/hand-over`, tokB);
  eq([h1.status, h1.json?.notified, h1.json?.job?.status], [200, true, "awaiting_confirmation"], "hand-over");
  const h2 = await call(BASE_B, "POST", `${JOBS}/${id}/hand-over`, tokB);
  eq([h2.status, h2.json?.notified], [200, false], "hand-over again");
  const [{ admins }] = await sqlB`SELECT count(*)::int AS admins FROM admins`;
  const n = await notices(sqlB, id);
  eq([n.notices, n.delivered, n.open], [1, admins - 1, admins - 1], "one notice, to every admin but the one who left it");
  const [{ mine }] = await sqlB`
    SELECT count(*)::int AS mine FROM user_notifications un JOIN notifications nt ON nt.id = un.notification_id
    WHERE nt.source_id = ${id} AND un.user_id = ${adminB}`;
  eq(mine, 0, "the admin who left it got no copy");
  const [msg] = await sqlB`SELECT message FROM notifications WHERE source_id = ${id} AND subject IN ${sqlB(CLI_NOTICE_TITLES)}`;
  expect(/left it for another admin/.test(msg.message) && !/command line/.test(msg.message), `notice text: ${msg.message}`);
  const c = await call(BASE_B, "POST", `${JOBS}/${id}/cancel`, tokB);
  eq([c.status, c.json?.job?.status], [200, "cancelled"], "cancel");
  eq((await notices(sqlB, id)).open, 0, "notices left open after the cancel");
  eq(diffCounts(bBefore, await tableCounts(sqlB)), [], "B's tables (nothing imported)");
});

const apiKey = { id: "", cfg: cfgDir("api-clients") };
const apiClient: { id: string; name: string; key: KeyPair | null; tokenUrl: string } = { id: "", name: `Zz p8 district reader ${run}`, key: null, tokenUrl: "" };

await step("api-clients with a key lacking the api-clients scope: the route answers 403, the CLI exits 3", async () => {
  const logFrom = LOG_A && existsSync(LOG_A) ? statSync(LOG_A).size : 0;
  const r = await cli(["api-clients", "list"], { config: cfgA, expect: 3 });
  expect(r.json.error, "a reason is given");
  if (LOG_A && existsSync(LOG_A)) {
    await Bun.sleep(500);
    const text = readFileSync(LOG_A).subarray(logFrom).toString("utf8");
    expect(/GET \/api\/admin\/data-exchange\/api-clients 403/.test(text), "server A's log has no 403 for the list");
  }
  console.log(`      ${r.json.error}`);
});

await step("api-clients add with a key made at run time: private key and unconfirmed --all-patients refused first", async () => {
  const k = await makeKey(BASE_A, tokA, `Zz p8 api clients ${run}`, ["api-clients"]);
  apiKey.id = k.id;
  await cli(["login", BASE_A], { config: apiKey.cfg, stdin: k.codeFile, expect: 0 });
  const pair = makeKeyPair("ES384");
  const pub = join(OUT, "api-client-public.json");
  const priv = join(OUT, "api-client-private.json");
  writeFileSync(pub, JSON.stringify(publicJwks(pair)), { mode: 0o600 });
  writeFileSync(priv, JSON.stringify({ keys: [privateJwk(pair)] }), { mode: 0o600 });
  const [m] = await sqlA`SELECT id FROM missions WHERE EXISTS (SELECT 1 FROM patients p WHERE p.mission_id = missions.id) ORDER BY created_at LIMIT 1`;
  const count = async () => (await sqlA`SELECT count(*)::int AS n FROM fhir_api_clients`)[0].n as number;
  const before = await count();
  const p = await cli(["api-clients", "add", "--name", apiClient.name, "--key-file", priv, "--mission", m.id], { config: apiKey.cfg, expect: 2 });
  expect(/private key/.test(p.json.error ?? ""), `private key answer: ${p.json.error}`);
  await cli(["api-clients", "add", "--name", apiClient.name, "--key-file", pub, "--all-patients"], { config: apiKey.cfg, expect: 2 });
  eq(await count(), before, "clients after the refusals");
  const t0 = await dbNow(sqlA);
  const r = await cli(["api-clients", "add", "--name", apiClient.name, "--key-file", pub, "--mission", m.id, "--contact", "Made-up data team"], { config: apiKey.cfg, expect: 0 });
  const c = r.json.data.client;
  apiClient.id = c.id;
  eq([c.name, c.state, c.patientScope, c.missionIds, c.keyIds], [apiClient.name, "active", "missions", [m.id], [pair.kid]], "the registered client");
  expect(!c.resourceTypes.includes("Practitioner") && !c.resourceTypes.includes("CareTeam") && c.resourceTypes.includes("Patient"), `default types ${c.resourceTypes}`);
  const fhir = new FhirApiClient({ fhirBase: c.fhirBaseUrl, clientId: c.id, key: pair });
  await fhir.token();
  expect(fhir.grantedScope, "a token for the new client");
  apiClient.key = pair;
  apiClient.tokenUrl = c.tokenUrl;
  const l = await cli(["api-clients", "list"], { config: apiKey.cfg, expect: 0 });
  expect(l.json.data.clients.some((x: any) => x.id === c.id && x.state === "active"), "list shows it");
  eq(await keyLogRows(sqlA, "api_client", apiKey.id, t0), 1, "api_client log row with the key");
});

await step("api-clients edit (types, bulk), revoke asks (exit 2), --yes revokes (token refused), again: already", async () => {
  const id = need(apiClient.id, "the client");
  const e = await cli(["api-clients", "edit", apiClient.name, "--types", "Patient,Condition", "--bulk", "no"], { config: apiKey.cfg, expect: 0 });
  eq([e.json.data.client.resourceTypes, e.json.data.client.bulkAllowed], [["Patient", "Condition"], false], "edited (CLI)");
  const [row] = await sqlA`SELECT resource_types, bulk_allowed, revoked_at FROM fhir_api_clients WHERE id = ${id}`;
  eq([[...row.resource_types].sort(), row.bulk_allowed, row.revoked_at], [["Condition", "Patient"], false, null], "edited (DB)");
  await cli(["api-clients", "revoke", id], { config: apiKey.cfg, expect: 2 });
  eq((await sqlA`SELECT revoked_at FROM fhir_api_clients WHERE id = ${id}`)[0].revoked_at, null, "still active after the unconfirmed revoke");
  const r = await cli(["api-clients", "revoke", id, "--yes"], { config: apiKey.cfg, expect: 0 });
  eq(r.json.data.client.state, "revoked", "revoked");
  // The token route of the revoked client (404 once no client is left: the API is off then).
  const assertion = signAssertion(need(apiClient.key, "the client's key"), id, apiClient.tokenUrl);
  const tok = await fetch(apiClient.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", scope: "system/*.rs", client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer", client_assertion: assertion }),
  });
  await tok.arrayBuffer();
  expect(tok.status === 401 || tok.status === 404, `a token after the revoke answered ${tok.status}`);
  const again = await cli(["api-clients", "revoke", apiClient.name, "--yes"], { config: apiKey.cfg, expect: 0 });
  eq([again.json.data.client.state, again.json.data.client.revokedAt], ["revoked", r.json.data.client.revokedAt], "revoked again: already revoked, unchanged");
  const [{ n }] = await sqlA`SELECT count(*)::int AS n FROM fhir_api_clients WHERE revoked_at IS NULL`;
  eq(n, 0, "active API clients left (phase-7 needs none)");
});

const second = { id: "", cfg: cfgDir("omar") };
const warnKey = { id: "", cfg: cfgDir("warn") };
const revKey = { id: "", cfg: cfgDir("revoke") };

await step("a key in its last week warns on every command (stderr, cli.warnings) and admins get one notice", async () => {
  const k = await makeKey(BASE_A, tokA, `Zz p8f warn ${run}`, ["export"]);
  warnKey.id = k.id;
  await cli(["login", BASE_A], { config: warnKey.cfg, stdin: k.codeFile, expect: 0 });
  await sqlA`UPDATE cli_keys SET expires_at = now() + interval '2 days 1 hour' WHERE id = ${k.id}`;
  for (const args of [["jobs"], ["whoami"]]) {
    const r = await cli([...args, "--quiet"], { config: warnKey.cfg, expect: 0 });
    eq(r.json.cli.warnings.map((w: any) => w.code), ["key_expiring"], `${args[0]}: cli.warnings`);
    expect(/This key expires in \d days/.test(r.err), `${args[0]}: the warning on stderr (with --quiet)`);
  }
  eq((await call(BASE_A, "GET", KEYS, tokA)).status, 200, "keys panel load");
  eq((await notices(sqlA, k.id)).notices, 1, "one expiry notice");
  eq((await call(BASE_A, "GET", KEYS, tokA)).status, 200, "keys panel again");
  eq((await notices(sqlA, k.id)).notices, 1, "still one notice");
});

await step("an expired key (expires_at moved by SQL) gets exit 3 on its next command", async () => {
  await sqlA`UPDATE cli_keys SET expires_at = now() - interval '1 minute' WHERE id = ${need(warnKey.id, "the key")}`;
  const r = await cli(["jobs"], { config: warnKey.cfg, expect: 3 });
  expect(/expired/.test(r.json.error ?? ""), `message: ${r.json.error}`);
});

await step("a revoked key: works, revoked in the admin route, exit 3 on the next command", async () => {
  const k = await makeKey(BASE_A, tokA, `Zz p8f revoke ${run}`, ["export"]);
  revKey.id = k.id;
  await cli(["login", BASE_A], { config: revKey.cfg, stdin: k.codeFile, expect: 0 });
  await cli(["jobs"], { config: revKey.cfg, expect: 0 });
  eq((await call(BASE_A, "DELETE", `${KEYS}/${k.id}`, tokA)).status, 200, "revoke");
  const r = await cli(["jobs"], { config: revKey.cfg, expect: 3 });
  expect(/revoked/.test(r.json.error ?? ""), `message: ${r.json.error}`);
});

await step("a key whose owner lost admin rights: exit 3 on the next command (rights put back after)", async () => {
  const tok = await login(BASE_A, SECOND_ADMIN);
  const k = await makeKey(BASE_A, tok, `Zz p8f second admin ${run}`, ["export"]);
  second.id = k.id;
  await cli(["login", BASE_A], { config: second.cfg, stdin: k.codeFile, expect: 0 });
  await cli(["jobs"], { config: second.cfg, expect: 0 });
  const [{ id: uid }] = await sqlA`SELECT id FROM users WHERE email = ${SECOND_ADMIN}`;
  const saved = await sqlA`SELECT to_jsonb(a) AS row FROM admins a WHERE user_id = ${uid}`;
  expect(saved.length === 1, "the second admin's row");
  await sqlA`DELETE FROM admins WHERE user_id = ${uid}`;
  try {
    const r = await cli(["jobs"], { config: second.cfg, expect: 3 });
    expect(/no longer an active admin/.test(r.json.error ?? ""), `message: ${r.json.error}`);
  } finally {
    await sqlA`INSERT INTO admins SELECT (jsonb_populate_record(NULL::admins, ${saved[0].row}::jsonb)).*`;
  }
  eq((await call(BASE_A, "DELETE", `${KEYS}/${k.id}`, tokA)).status, 200, "its key revoked afterwards");
});

await step("logout: the key revoked on the server and deleted here; whoami then exit 3", async () => {
  await cli(["logout"], { config: cfgA, expect: 0 });
  const [row] = await sqlA`SELECT revoked_at FROM cli_keys WHERE id = ${need(keyA.id, "key A")}`;
  expect(row.revoked_at, "key A revoked");
  eq(readdirSync(cfgA).filter((f) => f.endsWith(".json")), [], "config file removed");
  await cli(["whoami"], { config: cfgA, expect: 3 });
  await cli(["logout"], { config: cfgB, expect: 0 });
  if (apiKey.id) await cli(["logout"], { config: apiKey.cfg, expect: 0 });
});

await step("every command answered --json with one object; exit codes 3, 5, 10 and 130 seen", async () => {
  const want = ["login", "whoami", "doctor", "export all", "export patient", "import", "import undo", "jobs", "jobs show", "jobs watch", "jobs download", "jobs cancel", "logout"];
  want.push("api-clients list", "api-clients add", "api-clients edit", "api-clients revoke");
  if (OPENEMR) want.push("openemr status", "openemr connect", "openemr test", "openemr sign-in", "openemr recipe", "openemr pull", "openemr readiness", "openemr send");
  if (OPENEMR) want.push("openemr auto-send status", "openemr auto-send on", "openemr auto-send missions", "openemr auto-send off", "openemr document-category", "openemr disconnect");
  eq(want.filter((c) => !jsonCommands.has(c)), [], "commands never run with --json");
  eq([3, 5, 10, 130].filter((c) => !exitCodesSeen.has(c)), [], "exit codes not seen");
  console.log(`      ${jsonCommands.size} commands; exit codes ${[...exitCodesSeen].sort((a, b) => a - b).join(", ")}`);
});

await step("server logs and CLI output: no made-up patient name, no flc_", async () => {
  // Patient names on both servers (incl. what the pull brought), whole words of 3+ letters,
  // minus words that are also staff names (whoami and login print the admin's name).
  const staff = new Set<string>();
  const names = new Set<string>();
  for (const s of [sqlA, sqlB]) {
    for (const u of await s`SELECT first_name, last_name FROM users`) for (const w of `${u.first_name} ${u.last_name}`.split(/\s+/)) staff.add(w);
    for (const p of await s`SELECT first_name, last_name FROM patients`) for (const w of `${p.first_name ?? ""} ${p.last_name ?? ""}`.split(/\s+/)) if (w.length >= 3) names.add(w);
  }
  for (const w of staff) names.delete(w);
  const re = new RegExp(`\\b(${[...names].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`);
  // The search itself works: the exported Patient file (patient data, by design) has names.
  if (existsSync(zipA)) {
    const patients = spawnSync("unzip", ["-p", zipA, "Patient.ndjson"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).stdout;
    expect(patients.split("\n").some((l) => re.test(l)), "the name search finds nothing in the export's Patient file");
  }
  const texts: Array<[string, string]> = [["CLI output", readFileSync(TRANSCRIPT, "utf8")]];
  if (LOG_A && existsSync(LOG_A)) texts.push(["server A log", readFileSync(LOG_A).subarray(logStartA).toString("utf8")]);
  if (LOG_B && existsSync(LOG_B)) texts.push(["server B log", readFileSync(LOG_B).subarray(logStartB).toString("utf8")]);
  const hits: string[] = [];
  for (const [what, text] of texts) {
    const lines = text.split("\n");
    const nameLines = lines.filter((l) => re.test(l)).length;
    const flc = lines.filter((l) => l.includes("flc_")).length;
    console.log(`      ${what}: ${text.length} bytes, ${nameLines} lines with a name, ${flc} with flc_`);
    if (nameLines) hits.push(`${what}: ${nameLines} name lines`);
    if (flc) hits.push(`${what}: ${flc} flc_ lines`);
  }
  expect(texts.length === 3 || (!LOG_A && !LOG_B), "a server log set but not found");
  console.log(`      ${names.size} name words checked (${staff.size} staff words left out)`);
  eq(hits, [], "hits");
});

// ---------- total ----------

await sqlA.close();
await sqlB.close();
console.log(`(run ${run}: keys ${[keyA.id, keyB.id, warnKey.id, revKey.id, second.id].filter(Boolean).map((x) => x.slice(0, 8)).join(", ")}; output in ${OUT})`);
console.log(`\n${failed === 0 ? "PASS" : "FAIL"}  phase-8: ${passed} passed, ${failed} failed, ${passed + failed} total`);
process.exit(failed === 0 ? 0 : 1);
