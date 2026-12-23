// `firstline test-accounts create | list | remove` against a fake Firstline: what is sent, what
// is printed, where the passwords go, and what the CLI says when the server has them off.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ExitCode, type CliResult } from "@firstline/shared/cli";
import {
  TEST_ACCOUNTS_OFF_MESSAGE,
  TEST_ACCOUNTS_PATH,
  TEST_ACCOUNTS_REMOVE_PATH,
  TEST_ACCOUNT_SETS,
  type TestAccountsCreateResponse,
} from "@firstline/shared/test-accounts";
import { COMMANDS, commandName } from "../commands";
import { commandHelp, mainHelp } from "../help";
import { run } from "../main";
import { PAIR_CODE_TYPED, json, startFirstline, tempConfig, testIo } from "../fakeServer.test";
import { createRequest, parseAccountSpec, withoutPasswords } from "./testAccounts";

let fl: ReturnType<typeof startFirstline>;
let tmp: ReturnType<typeof tempConfig>;
/** Where --out files go in these tests: not the keys' folder. */
let outDir: string;

function authed(handler: (req: Request, url: URL, body: string) => Response | Promise<Response>) {
  return (req: Request, url: URL, body: string) => (fl.bearerOk(req) ? handler(req, url, body) : json({ error: "Sign in first" }, 401));
}
function newIo(opts: Parameters<typeof testIo>[0] = {}) {
  return testIo({ ...opts, env: { FIRSTLINE_CONFIG: tmp.dir, ...(opts.env ?? {}) } });
}
const calls = (method: string, path: string) => fl.fake.calls.filter((c) => c.method === method && c.path === path);

// Made-up values, short on purpose.
const PW1 = "made-up-pw-1";
const PW2 = "made-up-pw-2";
function created(over: Partial<TestAccountsCreateResponse> = {}): TestAccountsCreateResponse {
  return {
    server: "https://test.emr.example.org",
    label: "run-1",
    expiresAt: "2026-12-14T14:00:00.000Z",
    accounts: [
      { id: "u1", email: "run-1.admin1@testaccount.invalid", password: PW1, firstName: "Test", lastName: "Admin 1 (run-1)", kind: "triage", admin: true, state: "approved", specialties: [] },
      { id: "u2", email: "run-1.clinician1@testaccount.invalid", password: PW2, firstName: "Test", lastName: "Clinician 1 (run-1)", kind: "clinician", admin: false, state: "approved", specialties: ["Spine"] },
    ],
    patients: [],
    ...over,
  };
}

beforeEach(async () => {
  tmp = tempConfig();
  outDir = mkdtempSync(join(tmpdir(), "firstline-ta-"));
  fl = startFirstline({ scopes: ["api-clients"], now: () => new Date("2026-12-14T12:00:00.000Z") });
  expect(await run(["login", fl.server], newIo({ stdin: PAIR_CODE_TYPED }).io)).toBe(ExitCode.Ok);
});
afterEach(() => {
  fl.fake.stop();
  tmp.cleanup();
  rmSync(outDir, { recursive: true, force: true });
});

describe("the options, without a server", () => {
  test("--account: a kind, then admin, pending and specialties in any order", () => {
    expect(parseAccountSpec("triage")).toEqual({ kind: "triage" });
    expect(parseAccountSpec("triage:admin")).toEqual({ kind: "triage", admin: true });
    expect(parseAccountSpec("clinician:specialty=2")).toEqual({ kind: "clinician", specialtySlot: 2 });
    expect(parseAccountSpec("clinician:pending:specialty=Spine")).toEqual({ kind: "clinician", state: "pending", specialties: ["Spine"] });
    expect(parseAccountSpec("clinician:specialty=Hand & Upper Extremity:specialty=Spine").specialties).toEqual(["Hand & Upper Extremity", "Spine"]);
    for (const bad of ["doctor", "admin", "", "clinician:boss", "clinician:specialty=", "triage:password=x", "triage:email=me@clinic.example"]) {
      expect(() => parseAccountSpec(bad)).toThrow();
    }
  });

  test("the request body: a ready-made set as it is, or the accounts typed", () => {
    expect(createRequest({ set: "sync-rig" })).toEqual({ accounts: [...TEST_ACCOUNT_SETS["sync-rig"].accounts], patients: true });
    expect(createRequest({ set: "basic", label: "run-1", ttl: "15m" })).toEqual({
      accounts: [...TEST_ACCOUNT_SETS.basic.accounts],
      label: "run-1",
      ttlSeconds: 900,
    });
    expect(createRequest({ account: ["triage:admin", "clinician"], "with-patients": true })).toEqual({
      accounts: [{ kind: "triage", admin: true }, { kind: "clinician" }],
      patients: true,
    });
    for (const bad of [{ set: "basic", label: "Run 1" }, { set: "basic", ttl: "soon" }, { set: "basic", ttl: "8d" }, { set: "basic", ttl: "5s" }]) {
      expect(() => createRequest(bad)).toThrow();
    }
  });

  test("no option takes a password, a token or an e-mail address", () => {
    const options = COMMANDS.filter((c) => c.path[0] === "test-accounts").flatMap((c) => c.options.map((o) => o.name));
    expect(options.sort()).toEqual(["account", "all", "expired", "force", "label", "label", "out", "set", "ttl", "with-patients", "yes"]);
  });

  test("help: the three commands, the scope, and where it works", () => {
    expect(mainHelp()).toContain("Test accounts (test servers only):");
    for (const c of COMMANDS.filter((x) => x.path[0] === "test-accounts")) {
      const help = commandHelp(c);
      expect(`${commandName(c)}: ${help.includes("Needs a key with the api-clients scope.")}`).toBe(`${commandName(c)}: true`);
      expect(help).toContain("ALLOW_TEST_ACCOUNTS_ON");
      expect(help).toContain("Never on a demo server");
    }
    expect(commandHelp(COMMANDS.find((c) => commandName(c) === "test-accounts create")!)).toContain("Give exactly one of --account, --set.");
  });

  test("usage errors stop before any request", async () => {
    for (const argv of [
      ["test-accounts", "create"],
      ["test-accounts", "create", "--set", "basic", "--account", "triage"],
      ["test-accounts", "create", "--set", "everything"],
      ["test-accounts", "create", "--account", "doctor"],
      ["test-accounts", "create", "--set", "basic", "--password", "x"],
      ["test-accounts", "remove"],
      ["test-accounts", "remove", "--label", "a", "--all"],
      ["test-accounts", "remove", "--all"],
    ]) {
      expect(`${argv.join(" ")}: ${await run(argv, newIo().io)}`).toBe(`${argv.join(" ")}: ${ExitCode.Usage}`);
    }
    expect(calls("POST", TEST_ACCOUNTS_PATH)).toHaveLength(0);
    expect(calls("POST", TEST_ACCOUNTS_REMOVE_PATH)).toHaveLength(0);
  });
});

describe("firstline test-accounts create", () => {
  test("sends the set; prints each account with its password once, and how to remove the set", async () => {
    const posts: unknown[] = [];
    fl.fake.on(`POST ${TEST_ACCOUNTS_PATH}`, authed((_r, _u, body) => (posts.push(JSON.parse(body)), json(created(), 201))));
    const io = newIo();
    expect(await run(["test-accounts", "create", "--set", "basic", "--label", "run-1", "--ttl", "2h"], io.io)).toBe(ExitCode.Ok);
    expect(posts).toEqual([{ accounts: [...TEST_ACCOUNT_SETS.basic.accounts], label: "run-1", ttlSeconds: 7200 }]);
    const out = io.stdout();
    for (const s of ["run-1.admin1@testaccount.invalid", PW1, PW2, "triage, admin", "clinician, Spine", "2026-12-14T14:00:00.000Z", "firstline test-accounts remove --label run-1"]) {
      expect(out).toContain(s);
    }
    expect(io.stderr()).not.toContain(PW1);
  });

  test("--json: the server's answer under data, passwords included", async () => {
    fl.fake.on(`POST ${TEST_ACCOUNTS_PATH}`, authed(() => json(created(), 201)));
    const io = newIo();
    expect(await run(["test-accounts", "create", "--set", "basic", "--json"], io.io)).toBe(ExitCode.Ok);
    const result = JSON.parse(io.stdout()) as CliResult & { data: TestAccountsCreateResponse };
    expect(result.data).toEqual(created());
    expect(result.cli.command).toBe("test-accounts create");
  });

  test("--out: the passwords go to a file only the owner can read, and nowhere else", async () => {
    fl.fake.on(`POST ${TEST_ACCOUNTS_PATH}`, authed(() => json(created(), 201)));
    const file = join(outDir, "accounts.json");
    for (const extra of [[], ["--json"]]) {
      const io = newIo();
      expect(await run(["test-accounts", "create", "--set", "basic", "--out", file, "--force", ...extra], io.io)).toBe(ExitCode.Ok);
      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(created());
      expect(statSync(file).mode & 0o777).toBe(0o600);
      expect(io.stdout() + io.stderr()).not.toContain(PW1);
      expect(io.stdout() + io.stderr()).not.toContain(PW2);
      if (extra.length) {
        const result = JSON.parse(io.stdout()) as CliResult & { data: TestAccountsCreateResponse };
        expect(result.data).toEqual(withoutPasswords(created()));
        expect(result.cli.files).toEqual([file]);
      } else {
        expect(io.stdout()).toContain(`Passwords are in ${file}`);
      }
    }
  });

  test("--out on a file that exists: refused before anything is made; --force overwrites and narrows the mode", async () => {
    fl.fake.on(`POST ${TEST_ACCOUNTS_PATH}`, authed(() => json(created(), 201)));
    const file = join(outDir, "there.json");
    writeFileSync(file, "old", { mode: 0o644 });
    expect(await run(["test-accounts", "create", "--set", "basic", "--out", file], newIo().io)).toBe(ExitCode.Usage);
    expect(calls("POST", TEST_ACCOUNTS_PATH)).toHaveLength(0);
    expect(readFileSync(file, "utf8")).toBe("old");
    expect(await run(["test-accounts", "create", "--set", "basic", "--out", file, "--force"], newIo().io)).toBe(ExitCode.Ok);
    expect(statSync(file).mode & 0o777).toBe(0o600);
  });

  test("the passwords can't be saved: says the set exists and how to remove it", async () => {
    fl.fake.on(`POST ${TEST_ACCOUNTS_PATH}`, authed(() => json(created(), 201)));
    const io = newIo();
    const file = join(outDir, "no-such-folder", "accounts.json");
    expect(await run(["test-accounts", "create", "--set", "basic", "--out", file], io.io)).toBe(ExitCode.Failed);
    expect(existsSync(file)).toBe(false);
    expect(io.stderr()).toContain('The set "run-1" was made');
    expect(io.stderr()).toContain("firstline test-accounts remove --label run-1");
    expect(io.stdout() + io.stderr()).not.toContain(PW1);
  });

  test("a server with test accounts off (its not-found page): said plainly, exit 6", async () => {
    const page = () => new Response("<!DOCTYPE html><html><body>404</body></html>", { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
    fl.fake.on(`POST ${TEST_ACCOUNTS_PATH}`, page);
    fl.fake.on(`GET ${TEST_ACCOUNTS_PATH}`, page);
    fl.fake.on(`POST ${TEST_ACCOUNTS_REMOVE_PATH}`, page);
    for (const argv of [
      ["test-accounts", "create", "--set", "basic"],
      ["test-accounts", "list"],
      ["test-accounts", "remove", "--expired"],
    ]) {
      const io = newIo();
      expect(`${argv.join(" ")}: ${await run(argv, io.io)}`).toBe(`${argv.join(" ")}: ${ExitCode.NotSetUp}`);
      expect(io.stderr()).toContain(TEST_ACCOUNTS_OFF_MESSAGE);
      expect(io.stdout()).toBe("");
    }
    const io = newIo();
    expect(await run(["test-accounts", "list", "--json"], io.io)).toBe(ExitCode.NotSetUp);
    expect((JSON.parse(io.stdout()) as CliResult).error).toBe(TEST_ACCOUNTS_OFF_MESSAGE);
  });

  test("the server's refusals come through with their exit codes", async () => {
    const answers: Array<[number, string, number, string]> = [
      [400, "A set holds 30 accounts at most.", ExitCode.Usage, "A set holds 30 accounts at most."],
      [403, "This key can't do that.", ExitCode.KeyRefused, "This key can't do that."],
      [409, 'A set labelled "run-1" exists. Remove it first, or use another label.', ExitCode.WrongState, 'A set labelled "run-1" exists.'],
      // 429 is waited on and tried again for two minutes (http.ts); then it is said as what it is.
      [429, "Too many sets.", ExitCode.Failed, "Too many sets of test accounts were made on this server in the last 10 minutes."],
    ];
    for (const [status, error, exit, shown] of answers) {
      fl.fake.on(`POST ${TEST_ACCOUNTS_PATH}`, authed(() => json({ error }, status)));
      const io = newIo();
      expect(`${status}: ${await run(["test-accounts", "create", "--set", "basic"], io.io)}`).toBe(`${status}: ${exit}`);
      expect(io.stderr()).toContain(shown);
      expect(io.stderr()).not.toContain("Couldn't reach");
    }
  });
});

describe("firstline test-accounts list and remove", () => {
  const set = {
    label: "run-1",
    expiresAt: "2026-12-14T14:00:00.000Z",
    expired: false,
    createdAt: "2026-12-14T12:00:00.000Z",
    createdBy: "Amira Haddad",
    accounts: withoutPasswords(created()).accounts,
    patientCount: 4,
  };

  test("list: each set with its accounts, and never a password", async () => {
    fl.fake.on(`GET ${TEST_ACCOUNTS_PATH}`, authed(() => json({ server: "https://test.emr.example.org", sets: [set, { ...set, label: "old", expired: true }] })));
    const io = newIo();
    expect(await run(["test-accounts", "list"], io.io)).toBe(ExitCode.Ok);
    for (const s of ["run-1  (until 2026-12-14T14:00:00.000Z)", "old  (expired", "by Amira Haddad", "2 accounts", "4 patients", "run-1.clinician1@testaccount.invalid"]) {
      expect(io.stdout()).toContain(s);
    }
    fl.fake.on(`GET ${TEST_ACCOUNTS_PATH}`, authed(() => json({ server: "https://test.emr.example.org", sets: [] })));
    const empty = newIo();
    expect(await run(["test-accounts", "list"], empty.io)).toBe(ExitCode.Ok);
    expect(empty.stdout()).toContain("No test accounts on https://test.emr.example.org.");
  });

  test("remove: sends exactly what was asked and prints the rows by table", async () => {
    const posts: unknown[] = [];
    fl.fake.on(
      `POST ${TEST_ACCOUNTS_REMOVE_PATH}`,
      authed((_r, _u, body) => (posts.push(JSON.parse(body)), json({ labels: ["run-1"], accounts: 6, patients: 5, rows: { users: 6, patients: 5, notes: 2 }, files: { deleted: 1, failed: 0 } }))),
    );
    const io = newIo();
    expect(await run(["test-accounts", "remove", "--label", "run-1"], io.io)).toBe(ExitCode.Ok);
    expect(await run(["test-accounts", "remove", "--expired"], newIo().io)).toBe(ExitCode.Ok);
    expect(await run(["test-accounts", "remove", "--all", "--yes"], newIo().io)).toBe(ExitCode.Ok);
    expect(posts).toEqual([{ label: "run-1" }, { expired: true }, { all: true }]);
    expect(io.stdout()).toContain("Removed 6 accounts and 5 patients (run-1).");
    expect(io.stdout()).toContain("Rows by table: notes 2, patients 5, users 6");
    expect(io.stdout()).toContain("Stored files: 1 deleted.");
  });

  test("remove --all asks in a terminal; no is no", async () => {
    let posts = 0;
    fl.fake.on(`POST ${TEST_ACCOUNTS_REMOVE_PATH}`, authed(() => (posts++, json({ labels: [], accounts: 0, patients: 0, rows: {}, files: { deleted: 0, failed: 0 } }))));
    const no = newIo({ tty: true, answers: ["n"] });
    expect(await run(["test-accounts", "remove", "--all"], no.io)).toBe(ExitCode.Failed);
    expect(no.stderr()).toContain("Nothing was removed.");
    expect(posts).toBe(0);
    const yes = newIo({ tty: true, answers: ["y"] });
    expect(await run(["test-accounts", "remove", "--all"], yes.io)).toBe(ExitCode.Ok);
    expect(posts).toBe(1);
    expect(yes.stdout()).toContain("Nothing to remove.");
  });

  test("remove --label of a set that isn't there: the server's sentence, exit 4", async () => {
    fl.fake.on(`POST ${TEST_ACCOUNTS_REMOVE_PATH}`, authed(() => json({ error: 'No set of test accounts is labelled "gone".' }, 404)));
    const io = newIo();
    expect(await run(["test-accounts", "remove", "--label", "gone"], io.io)).toBe(ExitCode.NotFound);
    expect(io.stderr()).toContain('No set of test accounts is labelled "gone".');
    expect(io.stderr()).not.toContain("not switched on");
  });
});
