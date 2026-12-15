import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CLI_CONTRACT, ExitCode, type CliResult, type PairRequest } from "@firstline/shared/cli";
import { run } from "../main";
import { CLI_VERSION } from "../version";
import { PAIR_CODE_TYPED, startFirstline, tempConfig, testIo } from "../fakeServer.test";

const posix = process.platform !== "win32";
const DAY = 24 * 3600 * 1000;

let fl: ReturnType<typeof startFirstline>;
let tmp: ReturnType<typeof tempConfig>;
let t: ReturnType<typeof testIo>;

function newIo(opts: Parameters<typeof testIo>[0] = {}) {
  const io = testIo({ ...opts, env: { FIRSTLINE_CONFIG: tmp.dir, ...(opts.env ?? {}) } });
  // The fake server reads the test's clock.
  t = io;
  return io;
}

function setup(opts: Parameters<typeof startFirstline>[0] = {}) {
  tmp = tempConfig();
  t = testIo();
  fl = startFirstline({ now: () => t.io.now!(), ...opts });
}

async function login(): Promise<number> {
  const io = newIo({ stdin: `${PAIR_CODE_TYPED}\n` });
  return run(["login", fl.server], io.io);
}

afterEach(() => {
  fl?.fake.stop();
  tmp?.cleanup();
});

describe("firstline login", () => {
  beforeEach(() => setup());

  test("reads the code from stdin, pairs, saves a 600 key file", async () => {
    expect(await login()).toBe(ExitCode.Ok);
    expect(t.stdout()).toContain(`Paired with ${fl.server} as Amira Test (export, import).`);
    const files = readdirSync(tmp.dir);
    expect(files.length).toBe(1);
    const path = join(tmp.dir, files[0]);
    if (posix) expect(statSync(path).mode & 0o777).toBe(0o600);
    const saved = JSON.parse(readFileSync(path, "utf8"));
    expect(saved.keyId).toBe(fl.state.keyId);
    expect(saved.privateJwk.d).toBeTruthy();
    const pair = JSON.parse(fl.fake.calls.find((c) => c.path === "/api/cli/pair")!.body) as PairRequest;
    expect(pair.cliVersion).toBe(CLI_VERSION);
    expect("d" in pair.publicJwk).toBe(false);
    // The private key never travels.
    for (const c of fl.fake.calls) expect(c.body.includes(saved.privateJwk.d)).toBe(false);
    // The handshake came first.
    expect(fl.fake.calls[0].path).toBe("/api/cli/info");
  });

  test("asks for the code on a terminal", async () => {
    const io = newIo({ tty: true, answers: [PAIR_CODE_TYPED] });
    expect(await run(["login", fl.server], io.io)).toBe(ExitCode.Ok);
    expect(io.stderr()).toContain("Pairing code");
  });

  test("a wrong code is exit 3 and writes nothing", async () => {
    const io = newIo({ stdin: "AAAA-BBBBB-CCCCC\n" });
    expect(await run(["login", fl.server], io.io)).toBe(ExitCode.KeyRefused);
    expect(io.stderr()).toContain("That code isn't valid");
    expect(existsSync(tmp.dir) ? readdirSync(tmp.dir).filter((f) => f.endsWith(".json")) : []).toEqual([]);
  });

  test("no code, or not a code, is exit 2 before anything is sent to pair", async () => {
    let io = newIo({ stdin: "" });
    expect(await run(["login", fl.server], io.io)).toBe(ExitCode.Usage);
    io = newIo({ stdin: "hello\n" });
    expect(await run(["login", fl.server], io.io)).toBe(ExitCode.Usage);
    expect(fl.fake.calls.some((c) => c.path === "/api/cli/pair")).toBe(false);
  });

  test("another contract major is exit 2 with the download line (CD13)", async () => {
    fl.fake.stop();
    setup({ contract: "9.0" });
    const io = newIo({ stdin: `${PAIR_CODE_TYPED}\n` });
    expect(await run(["login", fl.server], io.io)).toBe(ExitCode.Usage);
    expect(io.stderr()).toContain(`Download the CLI again: ${fl.server}/cli/firstline.mjs`);
    expect(fl.fake.calls.some((c) => c.path === "/api/cli/pair")).toBe(false);
  });

  test("plain http to another machine is refused (exit 2)", async () => {
    const io = newIo({ stdin: `${PAIR_CODE_TYPED}\n` });
    expect(await run(["login", "http://emr.example.org"], io.io)).toBe(ExitCode.Usage);
  });

  test("--json prints the pairing without the private key", async () => {
    const io = newIo({ stdin: `${PAIR_CODE_TYPED}\n` });
    expect(await run(["login", fl.server, "--json"], io.io)).toBe(ExitCode.Ok);
    const r = JSON.parse(io.stdout()) as CliResult;
    expect(r.cli.command).toBe("login");
    expect(r.cli.contract).toBe(CLI_CONTRACT);
    expect((r.data as { keyName: string }).keyName).toBe("test laptop");
    expect(io.stdout()).not.toContain('"d"');
    expect(r.cli.files.length).toBe(1);
  });

  test("a server whose CLI routes aren't built yet (501) is exit 6", async () => {
    fl.fake.on("GET /api/cli/info", () => new Response(JSON.stringify({ error: "The command line isn't available on this server yet" }), { status: 501 }));
    const io = newIo({ stdin: `${PAIR_CODE_TYPED}\n` });
    expect(await run(["login", fl.server], io.io)).toBe(ExitCode.NotSetUp);
    expect(io.stderr()).toContain("isn't available on this server yet");
  });
});

describe("firstline whoami", () => {
  beforeEach(() => setup());

  test("server, admin, key, scopes, expiry, last use", async () => {
    await login();
    const io = newIo();
    expect(await run(["whoami"], io.io)).toBe(ExitCode.Ok);
    const text = io.stdout();
    for (const s of [fl.server, "Amira Test", "test laptop", "export, import", "192.0.2.10", "active"]) expect(text).toContain(s);
    expect(io.stderr()).not.toContain("expires");
  });

  test("tells the server its version: cli_version on the token form and User-Agent firstline/<v>", async () => {
    await login();
    const io = newIo();
    expect(await run(["whoami"], io.io)).toBe(ExitCode.Ok);
    const tokenCall = fl.fake.calls.find((c) => c.path === "/api/cli/token")!;
    expect(new URLSearchParams(tokenCall.body).get("cli_version")).toBe(CLI_VERSION);
    // The server's parser (apps/web/lib/cli/keys/code.ts → cliVersionFrom) reads `firstline/<v>`.
    for (const c of fl.fake.calls) expect(c.headers.get("user-agent")).toBe(`firstline/${CLI_VERSION}`);
  });

  test("--json carries the keys/self answer", async () => {
    await login();
    const io = newIo();
    expect(await run(["whoami", "--json"], io.io)).toBe(ExitCode.Ok);
    const r = JSON.parse(io.stdout()) as CliResult;
    expect((r.data as { key: { name: string } }).key.name).toBe("test laptop");
    expect(r.cli.warnings).toEqual([]);
  });

  test("not paired: exit 3", async () => {
    const io = newIo();
    expect(await run(["whoami"], io.io)).toBe(ExitCode.KeyRefused);
    expect(io.stderr()).toContain("firstline login");
  });

  test.skipIf(!posix)("a key file others can read: exit 3 with the chmod", async () => {
    await login();
    const path = join(tmp.dir, readdirSync(tmp.dir)[0]);
    chmodSync(path, 0o644);
    const io = newIo();
    expect(await run(["whoami"], io.io)).toBe(ExitCode.KeyRefused);
    expect(io.stderr()).toContain(`chmod 600 ${path}`);
    expect(fl.fake.calls.some((c) => c.path === "/api/cli/token")).toBe(false);
  });

  test("a revoked key: exit 3", async () => {
    await login();
    fl.state.revoked = true;
    const io = newIo();
    expect(await run(["whoami"], io.io)).toBe(ExitCode.KeyRefused);
    expect(io.stderr()).toContain("revoked");
  });

  test("an expired key: exit 3 naming the date", async () => {
    await login();
    t.clock.now += 91 * DAY;
    const io = newIo({ start: new Date(t.clock.now) });
    expect(await run(["whoami"], io.io)).toBe(ExitCode.KeyRefused);
    expect(io.stderr()).toContain("This key expired on");
  });
});

describe("expiry warning (CD15)", () => {
  for (const [days, words] of [
    [7, "expires in 7 days"],
    [3, "expires in 3 days"],
    [1, "expires within 24 hours"],
  ] as const) {
    test(`${days} day(s) left: one stderr line, also with --quiet, and in cli.warnings`, async () => {
      setup({ expiresInDays: days - 0.01 });
      await login();
      const io = newIo();
      expect(await run(["whoami", "--quiet"], io.io)).toBe(ExitCode.Ok);
      expect(io.stderr().split(words).length - 1).toBe(1);
      expect(io.stdout()).toBe("");
      const j = newIo();
      expect(await run(["whoami", "--json"], j.io)).toBe(ExitCode.Ok);
      const r = JSON.parse(j.stdout()) as CliResult;
      expect(r.cli.warnings.length).toBe(1);
      expect(r.cli.warnings[0].code).toBe("key_expiring");
      expect(r.cli.warnings[0].message).toContain(words);
      expect(r.cli.warnings[0].message).toContain("run firstline login again");
    });
  }

  test("login warns too when the new key is already in its last week", async () => {
    setup({ expiresInDays: 2.5 });
    expect(await login()).toBe(ExitCode.Ok);
    expect(t.stderr()).toContain("expires in 3 days");
  });
});

describe("firstline logout", () => {
  beforeEach(() => setup());

  test("revokes on the server and deletes the key file", async () => {
    await login();
    const io = newIo();
    expect(await run(["logout"], io.io)).toBe(ExitCode.Ok);
    expect(fl.state.revoked).toBe(true);
    expect(readdirSync(tmp.dir).filter((f) => f.endsWith(".json"))).toEqual([]);
    expect(io.stdout()).toContain("Revoked");
    const again = newIo();
    expect(await run(["whoami"], again.io)).toBe(ExitCode.KeyRefused);
  });

  test("an unreachable server: deleted here, told to revoke in Data exchange", async () => {
    await login();
    fl.fake.stop();
    const io = newIo();
    expect(await run(["logout", "--json"], io.io)).toBe(ExitCode.Ok);
    expect(readdirSync(tmp.dir).filter((f) => f.endsWith(".json"))).toEqual([]);
    expect(io.stderr()).toContain("Revoke");
    const r = JSON.parse(io.stdout()) as CliResult;
    expect((r.data as { revoked: boolean }).revoked).toBe(false);
  });
});
