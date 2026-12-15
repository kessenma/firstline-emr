import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ExitCode, type CliResult } from "@firstline/shared/cli";
import { run } from "../main";
import type { JobLike } from "../jobs";
import { PAIR_CODE_TYPED, json, startFirstline, tempConfig, testIo } from "../fakeServer.test";
import { normalizeFingerprint } from "../openemr/support";

const CONN = "/api/admin/data-exchange/connection";
const JOBS = "/api/admin/data-exchange/jobs";
const LOOKUP = "/api/admin/data-exchange/lookup";
// Made up, built at run time (no long literals).
const FP = Array.from({ length: 32 }, (_, i) => (i % 16).toString(16).toUpperCase().repeat(2)).join(":");
const OTHER_FP = Array.from({ length: 32 }, () => "0F").join(":");
const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const MISSION = "33333333-3333-4333-8333-333333333333";

let fl: ReturnType<typeof startFirstline>;
let tmp: ReturnType<typeof tempConfig>;
let t: ReturnType<typeof testIo>;

function view(over: Record<string, unknown> = {}) {
  return {
    baseUrl: "https://openemr.example.org/apis/default/fhir",
    privateNetwork: false,
    caCertificates: null,
    pinnedCertificate: null,
    serverSoftware: "OpenEMR",
    serverVersion: "8.6.0",
    fhirVersion: "4.0.1",
    capabilities: {},
    pull: { clientId: "pull-made-up", publicJwk: null, setupPath: "x", lastPullAt: null },
    send: { clientId: "send-made-up", signedIn: false, signedInAs: null, refreshTokenExpiresAt: null, tokenHint: null, lastSendAt: null, prescriptions: false },
    documentCategory: "medical_record",
    lastOkAt: "2026-12-14T11:00:00.000Z",
    lastError: null,
    counts: { patients: 0, listItems: 0, notes: 0, orders: 0 },
    createdAt: "2026-12-14T10:00:00.000Z",
    ...over,
  };
}

function job(over: Partial<JobLike> = {}): JobLike {
  return {
    id: "job-1",
    kind: "pull",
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
const typeReport = (over = {}) => ({ new: 0, matched: 0, possibleDuplicate: 0, changedHereKept: 0, skipped: [], failed: [], ...over });

/** A route that needs the CLI token. */
function authed(handler: (req: Request, url: URL, body: string) => Response | Promise<Response>) {
  return (req: Request, url: URL, body: string) => (fl.bearerOk(req) ? handler(req, url, body) : json({ error: "Sign in first" }, 401));
}

function newIo(opts: Parameters<typeof testIo>[0] = {}) {
  t = testIo({ ...opts, env: { FIRSTLINE_CONFIG: tmp.dir, ...(opts.env ?? {}) } });
  return t;
}

/** Steps for job-1: answers in order (the last repeats); confirm and cancel recorded. */
function jobRoutes(answers: JobLike[], afterConfirm: JobLike[] = [job({ status: "done", needsStep: false })]) {
  const seen = { steps: 0, confirm: [] as unknown[], cancel: 0, handOver: 0 };
  let queue = answers;
  let i = 0;
  fl.fake.on(`POST ${JOBS}/job-1/step`, authed(() => {
    seen.steps++;
    return json({ job: queue[Math.min(i++, queue.length - 1)] });
  }));
  fl.fake.on(`POST ${JOBS}/job-1/confirm`, authed((_r, _u, body) => {
    seen.confirm.push(JSON.parse(body || "{}"));
    queue = afterConfirm;
    i = 0;
    return json({ job: job({ status: "applying" }) });
  }));
  fl.fake.on(`POST ${JOBS}/job-1/cancel`, authed(() => {
    seen.cancel++;
    return json({ job: job({ status: "cancelled", needsStep: false }) });
  }));
  fl.fake.on(`POST ${JOBS}/job-1/hand-over`, authed(() => {
    seen.handOver++;
    return json({ job: answers[0], notified: seen.handOver === 1 });
  }));
  return seen;
}

beforeEach(async () => {
  tmp = tempConfig();
  t = testIo();
  fl = startFirstline({ now: () => t.io.now!(), scopes: ["openemr"] });
  const io = newIo({ stdin: PAIR_CODE_TYPED });
  expect(await run(["login", fl.server], io.io)).toBe(ExitCode.Ok);
});
afterEach(() => {
  fl.fake.stop();
  tmp.cleanup();
});

describe("firstline openemr status", () => {
  test("shows the connection without secrets", async () => {
    fl.fake.on(`GET ${CONN}`, authed(() => json({ configured: true, connection: view({ send: { ...view().send, signedIn: true, signedInAs: "admin", tokenHint: "ab…yz", prescriptions: true } }), notes: [] })));
    const io = newIo();
    expect(await run(["openemr", "status"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain("https://openemr.example.org/apis/default/fhir");
    expect(io.stdout()).toContain("OpenEMR 8.6.0");
    expect(io.stdout()).toContain("signed in as admin");
    expect(io.stdout()).not.toContain("ab…yz");
  });

  test("nothing connected: exit 6 with the next step", async () => {
    fl.fake.on(`GET ${CONN}`, authed(() => json({ configured: true, connection: null })));
    const io = newIo();
    expect(await run(["openemr", "status"], io.io)).toBe(ExitCode.NotSetUp);
    expect(io.stdout()).toContain("firstline openemr connect");
  });

  test("FHIR_CONNECTION_KEY missing (503): exit 6 naming the setting", async () => {
    fl.fake.on(`GET ${CONN}`, authed(() => json({ error: "Connecting to OpenEMR isn't set up on this server. Ask whoever runs it to set FHIR_CONNECTION_KEY", setting: "FHIR_CONNECTION_KEY" }, 503)));
    const io = newIo();
    expect(await run(["openemr", "status"], io.io)).toBe(ExitCode.NotSetUp);
    expect(io.stderr()).toContain("FHIR_CONNECTION_KEY");
  });

  test("a key without the openemr scope: exit 3", async () => {
    fl.fake.on(`GET ${CONN}`, () => json({ error: "This key may not do that (openemr)" }, 403));
    const io = newIo();
    expect(await run(["openemr", "status"], io.io)).toBe(ExitCode.KeyRefused);
  });
});

describe("firstline openemr connect", () => {
  function connectRoutes() {
    const bodies: Array<Record<string, unknown>> = [];
    fl.fake.on(`POST ${CONN}/certificate`, authed(() =>
      json({ subject: "CN=localhost", issuer: "CN=localhost", validFrom: "2026-01-01T00:00:00Z", validTo: "2027-01-01T00:00:00Z", fingerprint256: FP, selfSigned: true, namesHost: true, publiclyTrusted: false, problem: null }),
    ));
    fl.fake.on(`POST ${CONN}`, authed((_r, _u, body) => {
      bodies.push(JSON.parse(body));
      return json({ configured: true, connection: view(), notes: ["Enable the clients"], callbackUrl: null }, 201);
    }));
    return bodies;
  }

  test("connects with the address and prints the next steps", async () => {
    const bodies = connectRoutes();
    const io = newIo();
    expect(await run(["openemr", "connect", "openemr.example.org", "--private-network"], io.io)).toBe(ExitCode.Ok);
    expect(bodies[0]).toEqual({ baseUrl: "openemr.example.org", privateNetwork: true });
    expect(io.stdout()).toContain("Connected to https://openemr.example.org/apis/default/fhir (OpenEMR 8.6.0)");
    expect(io.stdout()).toContain('Edit "Firstline (pull)" (client id pull-made-up)');
    expect(io.stdout()).toContain("firstline openemr sign-in");
  });

  test("--ca-file sends the PEM; a file that isn't one is exit 2 before anything is sent", async () => {
    const bodies = connectRoutes();
    const pem = join(tmp.dir, "..", "ca.pem");
    writeFileSync(pem, "-----BEGIN CERTIFICATE-----\nMADEUP\n-----END CERTIFICATE-----\n");
    expect(await run(["openemr", "connect", "https://openemr.example.org", "--ca-file", pem], newIo().io)).toBe(ExitCode.Ok);
    expect(String(bodies[0].caCertificate)).toContain("BEGIN CERTIFICATE");
    const bad = join(tmp.dir, "..", "bad.pem");
    writeFileSync(bad, "not a certificate");
    expect(await run(["openemr", "connect", "https://openemr.example.org", "--ca-file", bad], newIo().io)).toBe(ExitCode.Usage);
    expect(bodies.length).toBe(1);
  });

  test("--trust-certificate without a terminal or --fingerprint: exit 2, nothing sent", async () => {
    connectRoutes();
    const io = newIo();
    expect(await run(["openemr", "connect", "https://openemr.example.org", "--trust-certificate"], io.io)).toBe(ExitCode.Usage);
    expect(fl.fake.calls.some((c) => c.path.startsWith(CONN))).toBe(false);
  });

  test("--fingerprint that matches (any spelling) pins it; one that doesn't is exit 9", async () => {
    const bodies = connectRoutes();
    const typed = `sha256:${FP.replace(/:/g, "").toLowerCase()}`;
    expect(normalizeFingerprint(typed)).toBe(FP);
    expect(await run(["openemr", "connect", "https://openemr.example.org", "--trust-certificate", "--fingerprint", typed], newIo().io)).toBe(ExitCode.Ok);
    expect(bodies[0].pinnedCertificate).toEqual({ fingerprint256: FP });
    const io = newIo();
    expect(await run(["openemr", "connect", "https://openemr.example.org", "--trust-certificate", "--fingerprint", OTHER_FP], io.io)).toBe(ExitCode.OpenEmrNeedsPerson);
    expect(bodies.length).toBe(1);
    expect(await run(["openemr", "connect", "https://openemr.example.org", "--trust-certificate", "--fingerprint", "abc"], newIo().io)).toBe(ExitCode.Usage);
  });

  test("on a terminal the fingerprint is shown and asked; no means nothing is connected", async () => {
    const bodies = connectRoutes();
    const io = newIo({ tty: true, answers: ["n"] });
    expect(await run(["openemr", "connect", "https://openemr.example.org", "--trust-certificate"], io.io)).toBe(ExitCode.Failed);
    expect(io.stderr()).toContain(FP);
    expect(bodies.length).toBe(0);
    expect(await run(["openemr", "connect", "https://openemr.example.org", "--trust-certificate"], newIo({ tty: true, answers: ["y"] }).io)).toBe(ExitCode.Ok);
    expect(bodies[0].pinnedCertificate).toEqual({ fingerprint256: FP });
  });

  test("already connected: exit 5, pointing at firstline openemr disconnect", async () => {
    fl.fake.on(`POST ${CONN}`, authed(() => json({ error: "A server is already connected. Disconnect it first." }, 409)));
    const io = newIo();
    expect(await run(["openemr", "connect", "https://openemr.example.org"], io.io)).toBe(ExitCode.WrongState);
    expect(io.stderr()).toContain("firstline openemr disconnect");
  });

  test("OpenEMR's own refusal (502 with words) isn't retried and keeps its fix line", async () => {
    let calls = 0;
    fl.fake.on(`POST ${CONN}`, authed(() => {
      calls++;
      return json({ error: "This address didn't answer like an OpenEMR FHIR server.", details: ["In OpenEMR: Admin → Config → Connectors"] }, 502);
    }));
    const io = newIo();
    expect(await run(["openemr", "connect", "https://openemr.example.org"], io.io)).toBe(ExitCode.Failed);
    expect(calls).toBe(1);
    expect(io.stderr()).toContain("In OpenEMR: Admin → Config → Connectors");
  });
});

describe("firstline openemr test", () => {
  test("ok: exit 0; a refusal with an OpenEMR setting to change: exit 9", async () => {
    let answer = { ok: true, message: "Pulling works: OpenEMR let Firstline read its patient records." } as Record<string, unknown>;
    fl.fake.on(`POST ${CONN}/test`, authed(() => json(answer)));
    const io = newIo();
    expect(await run(["openemr", "test", "pull"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain("Pulling works");
    expect(JSON.parse(fl.fake.calls.find((c) => c.path === `${CONN}/test`)!.body)).toEqual({ what: "pull" });
    answer = { ok: false, message: "OpenEMR refused Firstline's pull key.", fix: 'Admin → System → API Clients → Edit "Firstline (pull)" → Enable Client' };
    const io2 = newIo();
    expect(await run(["openemr", "test", "pull"], io2.io)).toBe(ExitCode.OpenEmrNeedsPerson);
    expect(io2.stderr()).toContain("In OpenEMR: Admin → System → API Clients");
    answer = { ok: false, message: "Sign in to OpenEMR first." };
    const io3 = newIo();
    expect(await run(["openemr", "test", "send"], io3.io)).toBe(ExitCode.OpenEmrNeedsPerson);
    expect(io3.stderr()).toContain("firstline openemr sign-in");
    answer = { ok: false, message: "OpenEMR answered the patient search with an error (500)." };
    expect(await run(["openemr", "test", "send"], newIo().io)).toBe(ExitCode.Failed);
  });
});

describe("firstline openemr sign-in", () => {
  test("prints the Firstline link and waits until a new sign-in shows", async () => {
    let polls = 0;
    fl.fake.on(`GET ${CONN}`, authed(() => {
      polls++;
      const signed = polls >= 4;
      return json({ configured: true, connection: view({ send: { ...view().send, signedIn: signed, signedInAs: signed ? "admin" : null, tokenHint: signed ? "ab…cd" : null, prescriptions: signed } }) });
    }));
    const io = newIo();
    expect(await run(["openemr", "sign-in"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain(`${fl.server}${CONN}/sign-in`);
    expect(io.stdout()).toContain("Signed in to OpenEMR as admin.");
    expect(io.sleeps).toEqual([5000, 5000, 5000]);
  });

  test("already signed in: waits for a newer sign-in, not the old one", async () => {
    let polls = 0;
    fl.fake.on(`GET ${CONN}`, authed(() => {
      polls++;
      const hint = polls >= 3 ? "ef…gh" : "ab…cd";
      return json({ configured: true, connection: view({ send: { ...view().send, signedIn: true, signedInAs: "admin", tokenHint: hint, prescriptions: true } }) });
    }));
    const io = newIo();
    expect(await run(["openemr", "sign-in"], io.io)).toBe(ExitCode.Ok);
    expect(io.sleeps.length).toBe(2);
  });

  test("no sign-in within 10 minutes: exit 9; polls slow down after two minutes", async () => {
    fl.fake.on(`GET ${CONN}`, authed(() => json({ configured: true, connection: view() })));
    const io = newIo();
    expect(await run(["openemr", "sign-in"], io.io)).toBe(ExitCode.OpenEmrNeedsPerson);
    expect(io.stderr()).toContain("No sign-in within 10 minutes");
    expect(io.sleeps.reduce((a, b) => a + b, 0)).toBe(10 * 60 * 1000);
    expect(io.sleeps.filter((ms) => ms === 5000).length).toBe(24);
    expect(io.sleeps.length).toBeLessThan(60);
  });

  test("nothing connected: exit 6", async () => {
    fl.fake.on(`GET ${CONN}`, authed(() => json({ configured: true, connection: null })));
    expect(await run(["openemr", "sign-in"], newIo().io)).toBe(ExitCode.NotSetUp);
  });

  test("--json: the link goes to stderr, stdout holds one object", async () => {
    let polls = 0;
    fl.fake.on(`GET ${CONN}`, authed(() => {
      polls++;
      return json({ configured: true, connection: view({ send: { ...view().send, signedIn: polls > 1, tokenHint: polls > 1 ? "ab…cd" : null } }) });
    }));
    const io = newIo();
    expect(await run(["openemr", "sign-in", "--json"], io.io)).toBe(ExitCode.Ok);
    expect(io.stderr()).toContain("/sign-in");
    const r = JSON.parse(io.stdout()) as CliResult;
    expect(r.cli.exitCode).toBe(0);
  });
});

describe("firstline openemr pull", () => {
  const dupReport = {
    byType: { Patient: typeReport({ new: 2, possibleDuplicate: 1 }) },
    possibleDuplicates: [{ incomingKey: "p1", existingPatientId: "e1", incomingLabel: "Patient 1 from OpenEMR: O. K., born 1990", existingLabel: "record no. 000007" }],
  };

  test("no possible duplicates, not interactive: applies and reports, exit 0", async () => {
    const pulls: unknown[] = [];
    fl.fake.on(`POST ${CONN}/pull`, authed((_r, _u, body) => {
      pulls.push(body ? JSON.parse(body) : null);
      return json({ job: job() }, 201);
    }));
    const seen = jobRoutes([job({ status: "awaiting_confirmation", needsStep: false, report: { byType: { Patient: typeReport({ new: 3 }) } } })], [job({ status: "done", needsStep: false, report: { byType: { Patient: typeReport({ new: 3 }) } } })]);
    const io = newIo();
    expect(await run(["openemr", "pull"], io.io)).toBe(ExitCode.Ok);
    expect(seen.confirm).toEqual([{ decisions: [] }]);
    expect(io.stderr()).toContain("Job job-1");
    expect(io.stdout()).toContain("3 new");
    expect(pulls).toEqual([{}]);
  });

  test("--mission is looked up by name and sent as its id", async () => {
    let body: unknown = null;
    fl.fake.on(`GET ${LOOKUP}`, authed((_r, url) => json({ patients: [], missions: [{ name: url.searchParams.get("mission"), matches: [{ id: MISSION, name: "Clinic A" }] }] })));
    fl.fake.on(`POST ${CONN}/pull`, authed((_r, _u, b) => {
      body = JSON.parse(b);
      return json({ job: job() }, 201);
    }));
    jobRoutes([job({ status: "done", needsStep: false })]);
    expect(await run(["openemr", "pull", "--mission", "Clinic A"], newIo().io)).toBe(ExitCode.Ok);
    expect(body).toEqual({ missionId: MISSION });
  });

  test("a mission name two missions share: exit 2 listing the ids", async () => {
    fl.fake.on(`GET ${LOOKUP}`, authed(() => json({ patients: [], missions: [{ name: "Clinic A", matches: [{ id: MISSION, name: "Clinic A" }, { id: P1, name: "Clinic A" }] }] })));
    const io = newIo();
    expect(await run(["openemr", "pull", "--mission", "Clinic A"], io.io)).toBe(ExitCode.Usage);
    expect(io.stderr()).toContain(MISSION);
    expect(io.stderr()).toContain(P1);
  });

  test("possible duplicates, unattended: hand-over, exit 10, nothing confirmed", async () => {
    fl.fake.on(`POST ${CONN}/pull`, authed(() => json({ job: job() }, 201)));
    const seen = jobRoutes([job({ status: "awaiting_confirmation", needsStep: false, report: dupReport })]);
    const io = newIo();
    expect(await run(["openemr", "pull", "--yes"], io.io)).toBe(ExitCode.NeedsDecision);
    expect(seen.handOver).toBe(1);
    expect(seen.confirm).toEqual([]);
  });

  test("--duplicates new adds them as new, never merges", async () => {
    fl.fake.on(`POST ${CONN}/pull`, authed(() => json({ job: job() }, 201)));
    const seen = jobRoutes([job({ status: "awaiting_confirmation", needsStep: false, report: dupReport })]);
    expect(await run(["openemr", "pull", "--duplicates", "new"], newIo().io)).toBe(ExitCode.Ok);
    expect(seen.confirm).toEqual([{ decisions: [{ incomingKey: "p1", decision: "new" }] }]);
  });

  test("--dry-run: preview, then the job is cancelled", async () => {
    fl.fake.on(`POST ${CONN}/pull`, authed(() => json({ job: job() }, 201)));
    const seen = jobRoutes([job(), job({ status: "awaiting_confirmation", needsStep: false, report: dupReport })]);
    const io = newIo();
    expect(await run(["openemr", "pull", "--dry-run"], io.io)).toBe(ExitCode.Ok);
    expect(seen.cancel).toBe(1);
    expect(seen.confirm).toEqual([]);
    expect(io.stderr()).toContain("Preview:");
    expect(io.stdout()).toContain("Dry run");
  });

  test("the pull client refused mid-run: exit 9 with what to fix", async () => {
    fl.fake.on(`POST ${CONN}/pull`, authed(() => json({ job: job() }, 201)));
    jobRoutes([job({ status: "failed", needsStep: false, error: "OpenEMR refused Firstline's pull sign-in. Check that the Firstline pull client is enabled in OpenEMR (Admin → System → API Clients)." })]);
    const io = newIo();
    expect(await run(["openemr", "pull"], io.io)).toBe(ExitCode.OpenEmrNeedsPerson);
    expect(io.stderr()).toContain("API Clients");
  });

  test("a pull already running: exit 5 naming it; --wait waits, then starts", async () => {
    let busy = true;
    fl.fake.on(`POST ${CONN}/pull`, authed(() => (busy ? json({ error: "A pull is already in progress; finish or cancel it first" }, 409) : json({ job: job() }, 201))));
    fl.fake.on(`GET ${JOBS}`, authed(() => json({ jobs: [job({ id: "job-0", status: "running" })] })));
    jobRoutes([job({ status: "done", needsStep: false })]);
    const io = newIo();
    expect(await run(["openemr", "pull"], io.io)).toBe(ExitCode.WrongState);
    expect(io.stderr()).toContain("firstline jobs watch job-0");
    const io2 = newIo({ onSleep: () => (busy = false) });
    expect(await run(["openemr", "pull", "--wait"], io2.io)).toBe(ExitCode.Ok);
    expect(io2.sleeps).toEqual([10_000]);
  });

  test("a pull waiting for a decision blocks even with --wait (exit 5, the job to decide)", async () => {
    fl.fake.on(`POST ${CONN}/pull`, authed(() => json({ error: "A pull is already in progress; finish or cancel it first" }, 409)));
    fl.fake.on(`GET ${JOBS}`, authed(() => json({ jobs: [job({ id: "job-0", status: "awaiting_confirmation" })] })));
    const io = newIo();
    expect(await run(["openemr", "pull", "--wait"], io.io)).toBe(ExitCode.WrongState);
    expect(io.stderr()).toContain("waits for a decision");
  });

  test("nothing connected (409 connect first): exit 6", async () => {
    fl.fake.on(`POST ${CONN}/pull`, authed(() => json({ error: "Connect an OpenEMR server first" }, 409)));
    expect(await run(["openemr", "pull"], newIo().io)).toBe(ExitCode.NotSetUp);
  });
});

describe("firstline openemr readiness and send", () => {
  const rows = [
    { patientId: P1, name: "Made Up Person", recordNumber: "000001", ready: true, reasons: [], alreadySent: false },
    { patientId: P2, name: "Other Madeup", recordNumber: "000002", ready: false, reasons: ["No date of birth"], alreadySent: false },
  ];

  function lookupRoutes() {
    fl.fake.on(`GET ${LOOKUP}`, authed((_r, url) => {
      const map: Record<string, string> = { "1": P1, "000002": P2 };
      return json({
        patients: url.searchParams.getAll("patient").map((ref) => ({ ref, id: map[ref] ?? null })),
        missions: url.searchParams.getAll("mission").map((name) => ({ name, matches: name === "Clinic A" ? [{ id: MISSION, name }] : [] })),
      });
    }));
  }

  test("readiness: record numbers and reasons, never names; exit 7 when some aren't ready", async () => {
    lookupRoutes();
    let body: unknown = null;
    fl.fake.on(`POST ${CONN}/readiness`, authed((_r, _u, b) => {
      body = JSON.parse(b);
      return json({ rows, serverName: "openemr.example.org" });
    }));
    const io = newIo();
    expect(await run(["openemr", "readiness", "--patients", "1, 000002"], io.io)).toBe(ExitCode.DoneWithProblems);
    expect(body).toEqual({ patientIds: [P1, P2] });
    expect(io.stdout()).toContain("no. 000002");
    expect(io.stdout()).toContain("No date of birth");
    expect(io.stdout()).toContain("1 of 2 ready");
    expect(io.stdout() + io.stderr()).not.toContain("Made Up");
    const json2 = newIo();
    await run(["openemr", "readiness", "--mission", "Clinic A", "--json"], json2.io);
    expect(json2.stdout()).not.toContain("Made Up");
  });

  test("an unknown record number: exit 4 naming it; a mission and patients together: exit 2", async () => {
    lookupRoutes();
    const io = newIo();
    expect(await run(["openemr", "readiness", "--patients", "1,999"], io.io)).toBe(ExitCode.NotFound);
    expect(io.stderr()).toContain("999");
    expect(await run(["openemr", "readiness", "--patients", "1", "--mission", "Clinic A"], newIo().io)).toBe(ExitCode.Usage);
    expect(await run(["openemr", "send", "--mission", "Clinic A", "--mission", "Clinic B"], newIo().io)).toBe(ExitCode.Usage);
  });

  function sendRoutes(final: JobLike) {
    const bodies: unknown[] = [];
    fl.fake.on(`POST ${CONN}/readiness`, authed(() => json({ rows, serverName: "openemr.example.org" })));
    fl.fake.on(`GET ${JOBS}`, authed(() => json({ jobs: [] })));
    fl.fake.on(`POST ${CONN}/send`, authed((_r, _u, b) => {
      bodies.push(JSON.parse(b));
      return json({ job: job({ kind: "send" }) }, 201);
    }));
    jobRoutes([final]);
    return bodies;
  }

  const sendReport = {
    byType: {},
    send: [
      { patientId: P1, ready: true, reasons: [], externalId: "9", items: [{ kind: "patient", localId: P1, outcome: "created" }, { kind: "problem", localId: "x", outcome: "refused", reason: "OpenEMR needs a start date" }] },
      { patientId: P2, ready: false, reasons: ["No date of birth"], externalId: null, items: [] },
    ],
  };

  test("send: readiness, then a stepped job with per-patient results by record number; exit 7 with problems", async () => {
    lookupRoutes();
    const bodies = sendRoutes(job({ kind: "send", status: "done", needsStep: false, report: sendReport }));
    const io = newIo();
    expect(await run(["openemr", "send", "--mission", "Clinic A", "--overwrite-changed"], io.io)).toBe(ExitCode.DoneWithProblems);
    expect(bodies).toEqual([{ selection: { missionId: MISSION }, overwrite: true }]);
    expect(io.stdout()).toContain("no. 000001");
    expect(io.stdout()).toContain("1 created · 1 refused");
    expect(io.stdout()).toContain("problem refused: OpenEMR needs a start date");
    expect(io.stdout()).toContain("no. 000002");
    expect(io.stdout() + io.stderr()).not.toContain("Made Up");
  });

  test("on a terminal it asks first; no sends nothing", async () => {
    lookupRoutes();
    const bodies = sendRoutes(job({ kind: "send", status: "done", needsStep: false }));
    expect(await run(["openemr", "send", "--patients", "1"], newIo({ tty: true, answers: ["n"] }).io)).toBe(ExitCode.Failed);
    expect(bodies).toEqual([]);
    expect(await run(["openemr", "send", "--patients", "1"], newIo({ tty: true, answers: ["y"] }).io)).toBe(ExitCode.Ok);
    expect(bodies.length).toBe(1);
  });

  test("the sign-in ran out mid-send: exit 9 with the sign-in line", async () => {
    lookupRoutes();
    sendRoutes(job({ kind: "send", status: "failed", needsStep: false, error: "Sign in to OpenEMR again" }));
    const io = newIo();
    expect(await run(["openemr", "send", "--patients", "1"], io.io)).toBe(ExitCode.OpenEmrNeedsPerson);
    expect(io.stderr()).toContain("firstline openemr sign-in");
  });

  test("not signed in (409): exit 9", async () => {
    lookupRoutes();
    fl.fake.on(`POST ${CONN}/readiness`, authed(() => json({ rows, serverName: "openemr.example.org" })));
    fl.fake.on(`GET ${JOBS}`, authed(() => json({ jobs: [] })));
    fl.fake.on(`POST ${CONN}/send`, authed(() => json({ error: "Sign in to OpenEMR first (step 3)" }, 409)));
    expect(await run(["openemr", "send", "--patients", "1"], newIo().io)).toBe(ExitCode.OpenEmrNeedsPerson);
  });

  test("a send already running: exit 5 unless --wait", async () => {
    lookupRoutes();
    sendRoutes(job({ kind: "send", status: "done", needsStep: false }));
    let running = true;
    fl.fake.on(`GET ${JOBS}`, authed(() => json({ jobs: running ? [job({ id: "job-0", kind: "send", status: "running" })] : [] })));
    const io = newIo();
    expect(await run(["openemr", "send", "--patients", "1"], io.io)).toBe(ExitCode.WrongState);
    expect(io.stderr()).toContain("job-0");
    expect(await run(["openemr", "send", "--patients", "1", "--wait"], newIo({ onSleep: () => (running = false) }).io)).toBe(ExitCode.Ok);
  });

  test("nobody ready: nothing sent, exit 7", async () => {
    lookupRoutes();
    const bodies = sendRoutes(job());
    fl.fake.on(`POST ${CONN}/readiness`, authed(() => json({ rows: [rows[1]], serverName: "openemr.example.org" })));
    expect(await run(["openemr", "send", "--patients", "000002"], newIo().io)).toBe(ExitCode.DoneWithProblems);
    expect(bodies).toEqual([]);
  });
});

describe("firstline openemr recipe", () => {
  test("uses the connected server's address and client ids", async () => {
    fl.fake.on(`GET ${CONN}`, authed(() => json({ configured: true, connection: view({ baseUrl: "https://localhost:9380/apis/default/fhir" }) })));
    const io = newIo();
    expect(await run(["openemr", "recipe"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain("OPENEMR_SETTING_site_addr_oath: 'https://localhost:9380'");
    expect(io.stdout()).toContain("UPDATE globals SET gl_value = 'https://localhost:9380' WHERE gl_name = 'site_addr_oath';");
    expect(io.stdout()).toContain("client id send-made-up");
    const d = newIo();
    expect(await run(["openemr", "recipe", "--docker"], d.io)).toBe(ExitCode.Ok);
    expect(d.stdout()).not.toContain("UPDATE");
  });

  test("nothing connected: the placeholder, or --address", async () => {
    fl.fake.on(`GET ${CONN}`, authed(() => json({ configured: true, connection: null })));
    const io = newIo();
    expect(await run(["openemr", "recipe"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain("No OpenEMR is connected yet");
    expect(io.stdout()).toContain("firstline openemr connect https://openemr.example.org");
    const io2 = newIo();
    expect(await run(["openemr", "recipe", "--sql", "--address", "emr.example.org/apis/default/fhir"], io2.io)).toBe(ExitCode.Ok);
    expect(io2.stdout()).toContain("'https://emr.example.org'");
    expect(await run(["openemr", "recipe", "--address", "https://x.example.org/'x"], newIo().io)).toBe(ExitCode.Usage);
  });

  test("--address for another server than the connected one: no client ids, the connect step first", async () => {
    fl.fake.on(`GET ${CONN}`, authed(() => json({ configured: true, connection: view() })));
    const io = newIo();
    expect(await run(["openemr", "recipe", "--address", "https://second.example.org"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).not.toContain("pull-made-up");
    expect(io.stdout()).toContain("firstline openemr connect https://second.example.org");
  });

  test("without FHIR_CONNECTION_KEY on the server, --address still works", async () => {
    fl.fake.on(`GET ${CONN}`, authed(() => json({ error: "not set up", setting: "FHIR_CONNECTION_KEY" }, 503)));
    expect(await run(["openemr", "recipe"], newIo().io)).toBe(ExitCode.NotSetUp);
    expect(await run(["openemr", "recipe", "--address", "https://emr.example.org"], newIo().io)).toBe(ExitCode.Ok);
  });

  test("--script to stdout, or --out written owner-only and never over a file without --force", async () => {
    fl.fake.on(`GET ${CONN}`, authed(() => json({ configured: true, connection: view() })));
    const io = newIo();
    expect(await run(["openemr", "recipe", "--script"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout().startsWith("#!/bin/sh\n")).toBe(true);
    expect(io.stdout()).toContain("SITE_ADDRESS='https://openemr.example.org'");
    expect(io.stdout()).toContain(`for the Firstline server ${fl.server} (commit abc1234)`);
    const out = join(tmp.dir, "..", "setup-openemr.sh");
    expect(await run(["openemr", "recipe", "--script", "--out", out], newIo().io)).toBe(ExitCode.Ok);
    expect(statSync(out).mode & 0o777).toBe(0o600);
    expect(readFileSync(out, "utf8")).toBe(io.stdout());
    const again = newIo();
    expect(await run(["openemr", "recipe", "--script", "--out", out], again.io)).toBe(ExitCode.Usage);
    expect(again.stderr()).toContain("--force");
    expect(await run(["openemr", "recipe", "--script", "--out", out, "--force"], newIo().io)).toBe(ExitCode.Ok);
    expect(existsSync(out)).toBe(true);
  });

  test("--out without --script, or two of --docker/--sql/--script: exit 2", async () => {
    expect(await run(["openemr", "recipe", "--out", "x.sh"], newIo().io)).toBe(ExitCode.Usage);
    expect(await run(["openemr", "recipe", "--docker", "--sql"], newIo().io)).toBe(ExitCode.Usage);
  });
});
