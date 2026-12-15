import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ExitCode, type CliKeySelfResponse, type CliResult } from "@firstline/shared/cli";
import { run } from "./main";
import type { DoctorCheck } from "./doctor";
import { PAIR_CODE_TYPED, json, startFirstline, tempConfig, testIo } from "./fakeServer.test";

const posix = process.platform !== "win32";
const DAY = 24 * 3600 * 1000;

let fl: ReturnType<typeof startFirstline>;
let tmp: ReturnType<typeof tempConfig>;
let t: ReturnType<typeof testIo>;

/** The doctor compares the clock with the server's Date header, so tests start at real time. */
function newIo(opts: Parameters<typeof testIo>[0] = {}) {
  t = testIo({ start: new Date(), ...opts, env: { FIRSTLINE_CONFIG: tmp.dir, ...(opts.env ?? {}) } });
  return t;
}

async function setup(opts: Parameters<typeof startFirstline>[0] = {}) {
  tmp = tempConfig();
  t = testIo({ start: new Date() });
  fl = startFirstline({ now: () => t.io.now!(), scopes: ["export", "openemr"], ...opts });
  const io = newIo({ stdin: PAIR_CODE_TYPED });
  expect(await run(["login", fl.server], io.io)).toBe(ExitCode.Ok);
}

function withReadiness(readiness: CliKeySelfResponse["readiness"]) {
  fl.fake.on("GET /api/cli/keys/self", (req) =>
    fl.bearerOk(req) ? json({ server: fl.server, key: fl.keyView(), readiness } satisfies CliKeySelfResponse) : json({ error: "no" }, 401),
  );
}

function connection(answer: { status: number; body: unknown }) {
  fl.fake.on("GET /api/admin/data-exchange/connection", (req) => (fl.bearerOk(req) ? json(answer.body, answer.status) : json({ error: "no" }, 401)));
}

const connected = {
  configured: true,
  connection: {
    baseUrl: "https://openemr.example.org",
    serverVersion: "8.6.0",
    send: { signedIn: true },
    lastError: null,
  },
};

async function doctor(args: string[] = []) {
  const io = newIo();
  const code = await run(["doctor", "--json", ...args], io.io);
  const r = JSON.parse(io.stdout()) as CliResult;
  const checks = (r.data as { checks: DoctorCheck[] }).checks;
  const by = (id: string) => checks.find((c) => c.id === id);
  return { code, r, checks, by, io };
}

afterEach(() => {
  fl?.fake.stop();
  tmp?.cleanup();
});

describe("firstline doctor", () => {
  beforeEach(() => setup());

  test("every check green, one line each, exit 0", async () => {
    withReadiness({ objectStorage: true, connectionKey: true, autoSend: false });
    connection({ status: 200, body: connected });
    const { code, checks, r } = await doctor();
    expect(code).toBe(ExitCode.Ok);
    expect(checks.map((c) => c.id)).toEqual([
      "config",
      "reachable",
      "contract",
      "clock",
      "key",
      "scopes",
      "admin",
      "storage",
      "connection-key",
      "openemr",
      "auto-send",
    ]);
    for (const c of checks) expect(c.status).toBe("ok");
    expect(r.cli.exitCode).toBe(0);
  });

  test("human output: one line per check", async () => {
    withReadiness({ objectStorage: true, connectionKey: true, autoSend: true });
    connection({ status: 200, body: connected });
    const io = newIo();
    expect(await run(["doctor"], io.io)).toBe(ExitCode.Ok);
    const lines = io.stdout().trim().split("\n");
    expect(lines.length).toBe(11);
    expect(lines.every((l) => l.startsWith("ok "))).toBe(true);
  });

  test("a server that reports nothing yet: unknown, not red", async () => {
    // keys/self without readiness, and a key without the openemr scope.
    fl.fake.stop();
    await setup({ scopes: ["export"] });
    const { code, by } = await doctor();
    expect(code).toBe(ExitCode.Ok);
    for (const id of ["storage", "connection-key", "openemr", "auto-send"]) expect(by(id)!.status).toBe("unknown");
  });

  test("no object storage: red with what to do, exit 6", async () => {
    withReadiness({ objectStorage: false, connectionKey: true });
    connection({ status: 200, body: connected });
    const { code, by } = await doctor();
    expect(code).toBe(ExitCode.NotSetUp);
    expect(by("storage")!.status).toBe("fail");
    expect(by("storage")!.message).toContain("export all");
  });

  test("FHIR_CONNECTION_KEY missing (the connection route answers 503): red, exit 6", async () => {
    connection({ status: 503, body: { error: "Connecting to OpenEMR isn't set up on this server. Ask whoever runs it to set FHIR_CONNECTION_KEY" } });
    const { code, by } = await doctor();
    expect(code).toBe(ExitCode.NotSetUp);
    expect(by("connection-key")!.status).toBe("fail");
    expect(by("connection-key")!.message).toContain("FHIR_CONNECTION_KEY");
    // One line of the CLI's own, not the route's sentence glued to it.
    expect(by("connection-key")!.message).not.toContain("Ask whoever runs it");
    expect(by("connection-key")!.message).not.toContain("..");
    expect(by("openemr")!.status).toBe("unknown");
  });

  test("OpenEMR not signed in: a warning naming the command", async () => {
    withReadiness({ objectStorage: true, connectionKey: true });
    connection({ status: 200, body: { ...connected, connection: { ...connected.connection, send: { signedIn: false } } } });
    const { code, by } = await doctor();
    expect(code).toBe(ExitCode.Ok);
    expect(by("openemr")!.status).toBe("warn");
    expect(by("openemr")!.message).toContain("firstline openemr sign-in");
  });

  test("another contract: red, exit 2, nothing after it is asked", async () => {
    fl.fake.on("GET /api/cli/info", () => json({ contract: "7.0", commit: null }));
    const { code, by, checks } = await doctor();
    expect(code).toBe(ExitCode.Usage);
    expect(by("contract")!.status).toBe("fail");
    expect(checks.some((c) => c.id === "key")).toBe(false);
    expect(fl.fake.calls.some((c) => c.path === "/api/cli/token")).toBe(false);
  });

  test("server unreachable: red at once (no 2-minute wait), exit 8", async () => {
    fl.fake.stop();
    const { code, by, io } = await doctor();
    expect(code).toBe(ExitCode.Unreachable);
    expect(by("reachable")!.status).toBe("fail");
    expect(io.sleeps).toEqual([]);
  });

  test("this machine's clock off by minutes: red", async () => {
    const io = newIo({ start: new Date(Date.now() - 5 * 60 * 1000) });
    const code = await run(["doctor", "--json"], io.io);
    const checks = (JSON.parse(io.stdout()).data as { checks: DoctorCheck[] }).checks;
    expect(checks.find((c) => c.id === "clock")!.status).toBe("fail");
    expect(checks.find((c) => c.id === "clock")!.message).toContain("minutes");
    expect(code).not.toBe(ExitCode.Ok);
  });

  test("a revoked key: red, exit 3", async () => {
    fl.state.revoked = true;
    const { code, by } = await doctor();
    expect(code).toBe(ExitCode.KeyRefused);
    expect(by("key")!.status).toBe("fail");
  });

  test.skipIf(!posix)("a key file others can read: red with the chmod, exit 3", async () => {
    chmodSync(join(tmp.dir, readdirSync(tmp.dir)[0]), 0o640);
    const { code, by } = await doctor();
    expect(code).toBe(ExitCode.KeyRefused);
    expect(by("config")!.message).toContain("chmod 600");
  });
});

describe("firstline doctor: expiry (CD15)", () => {
  test("a key in its last 3 days: yellow line, the warning, exit 0", async () => {
    await setup({ expiresInDays: 2.5 });
    withReadiness({ objectStorage: true, connectionKey: true });
    connection({ status: 200, body: connected });
    const { code, by, r } = await doctor();
    expect(code).toBe(ExitCode.Ok);
    expect(by("key")!.status).toBe("warn");
    expect(r.cli.warnings.map((w) => w.code)).toEqual(["key_expiring"]);
    expect(t.stderr().split("expires in 3 days").length - 1).toBe(1);
  });

  test("more than a week left: green with the days left", async () => {
    await setup({ expiresInDays: 30 });
    const { by } = await doctor();
    expect(by("key")!.status).toBe("ok");
    expect(by("key")!.message).toContain("30 days left");
    void DAY;
  });
});
