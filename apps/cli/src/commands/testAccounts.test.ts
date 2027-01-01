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
  KEPT_ADMIN_REASON,
  TEST_ACCOUNTS_REMOVE_PATH,
  TEST_ACCOUNTS_ROTATE_PATH,
  TEST_ACCOUNTS_STATUS_PATH,
  TEST_ACCOUNT_SETS,
  type TestAccountSetView,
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
    kept: false,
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

  test("--keep: a set with no end; an admin in it needs --keep-admin; never together with --ttl", () => {
    expect(createRequest({ account: ["clinician"], keep: true })).toEqual({ accounts: [{ kind: "clinician" }], keep: true });
    expect(createRequest({ account: ["triage:admin"], keep: true, "keep-admin": true })).toEqual({ accounts: [{ kind: "triage", admin: true }], keep: true, keepAdmin: true });
    // Refused here, before any request, with the reason.
    expect(() => createRequest({ set: "basic", keep: true })).toThrow(KEPT_ADMIN_REASON);
    expect(() => createRequest({ account: ["clinician"], keep: true, ttl: "2h" })).toThrow("--keep");
    expect(() => createRequest({ account: ["clinician"], "keep-admin": true })).toThrow("--keep-admin");
    const help = commandHelp(COMMANDS.find((c) => commandName(c) === "test-accounts create")!);
    for (const text of ["--keep", "--keep-admin", "only while test accounts are switched on", "20 kept accounts", "never removed by --expired", KEPT_ADMIN_REASON]) {
      expect(help).toContain(text);
    }
  });

  test("no option takes a password, a token or an e-mail address", () => {
    const options = COMMANDS.filter((c) => c.path[0] === "test-accounts").flatMap((c) => c.options.map((o) => o.name));
    expect(options.sort()).toEqual([
      "account", "all", "cases-csv", "expired", "force", "force", "keep", "keep-admin", "label", "label", "label", "mine", "mission-shape", "only", "others",
      "others", "out", "out", "set", "stale", "ttl", "with-patients", "yes", "yes",
    ]);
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
  test("create --keep: says kept instead of an end, and how such a set is found again", async () => {
    const posts: unknown[] = [];
    fl.fake.on(`POST ${TEST_ACCOUNTS_PATH}`, authed((_r, _u, body) => (posts.push(JSON.parse(body)), json(created({ label: "bot", expiresAt: null, kept: true }), 201))));
    const io = newIo();
    expect(await run(["test-accounts", "create", "--account", "clinician", "--label", "bot", "--keep"], io.io)).toBe(ExitCode.Ok);
    expect(posts).toEqual([{ accounts: [{ kind: "clinician" }], label: "bot", keep: true }]);
    expect(io.stdout()).toContain("They are kept: no end of their own.");
    expect(io.stdout()).toContain("firstline test-accounts rotate --label bot");
    expect(io.stdout()).not.toContain("They stop working at");
  });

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

  test("--mission-shape: asks for the mission and its patients; says where the list is; writes the rows to import", async () => {
    const posts: unknown[] = [];
    const mission = {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Test mission (run-1)",
      shape: "before_arrival" as const,
      startDate: "2026-12-21",
      endDate: "2026-12-25",
      timeZone: "UTC",
      plannedCases: 8,
      patients: 12,
      waiting: 4,
      importRows: [{ mrn: "1050", plannedOn: "2026-12-21", operation: "Tendon transfer, hand", room: "Room 1", listPosition: 2 }],
    };
    fl.fake.on(`POST ${TEST_ACCOUNTS_PATH}`, authed((_r, _u, body) => (posts.push(JSON.parse(body)), json(created({ mission }), 201))));
    const csv = join(outDir, "rows.csv");
    const io = newIo();
    expect(await run(["test-accounts", "create", "--set", "basic", "--label", "run-1", "--mission-shape", "before-arrival", "--cases-csv", csv], io.io)).toBe(ExitCode.Ok);
    expect(posts).toEqual([{ accounts: [...TEST_ACCOUNT_SETS.basic.accounts], label: "run-1", patients: true, missionShape: "before_arrival" }]);
    const out = io.stdout();
    expect(out).toContain('Mission "Test mission (run-1)" (before the team arrives): 2026-12-21 to 2026-12-25');
    expect(out).toContain("12 made-up patients, 8 cases planned, 4 waiting for a case.");
    expect(out).toContain(`firstline cases import --mission ${mission.id} ${csv}`);
    expect(readFileSync(csv, "utf8").split("\r\n")[1]).toBe("1050,,,,2026-12-21,\"Tendon transfer, hand\",Room 1,2,,,,");
    expect(statSync(csv).mode & 0o777).toBe(0o600);
    // --cases-csv only goes with the shape that has rows to import.
    expect(await run(["test-accounts", "create", "--set", "basic", "--mission-shape", "on-ground", "--cases-csv", csv], newIo().io)).toBe(ExitCode.Usage);
    expect(await run(["test-accounts", "create", "--set", "basic", "--mission-shape", "sideways"], newIo().io)).toBe(ExitCode.Usage);
    expect(posts).toHaveLength(1);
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

describe("firstline test-accounts status", () => {
  const on = {
    server: "https://test.emr.example.org",
    on: true,
    address: "https://test.emr.example.org",
    sets: { total: 3, mine: 1, kept: 1, expired: 1, stale: 2 },
    accounts: { total: 7, limit: 200, kept: 2, keptLimit: 20 },
    staleAfterDays: 14,
    oldestUnusedKept: { label: "bot", since: "2026-11-20T12:00:00.000Z" },
    warnings: ["3 patient records here were made by accounts that are neither test accounts nor the seed's. If any belongs to a real person, remove the test accounts and switch them off."],
  };

  test("on: the address compared, the counts, the oldest kept set and the warning; exit 0", async () => {
    fl.fake.on(`GET ${TEST_ACCOUNTS_STATUS_PATH}`, authed(() => json(on)));
    const io = newIo();
    expect(await run(["test-accounts", "status"], io.io)).toBe(ExitCode.Ok);
    for (const text of [
      "Test accounts are switched on on https://test.emr.example.org.",
      "The address the server compares the setting with: https://test.emr.example.org",
      "Sets: 3 (yours 1, kept 1, expired 1)",
      "Accounts: 7 of 200; kept 2 of 20",
      "Unused for 14 days or more: 2 sets (firstline test-accounts list --stale 14d)",
      "The kept set unused for longest: bot, nothing since 2026-11-20T12:00:00.000Z",
      "Warning: 3 patient records here",
    ]) {
      expect(io.stdout()).toContain(text);
    }
    const asJson = newIo();
    expect(await run(["test-accounts", "status", "--json"], asJson.io)).toBe(ExitCode.Ok);
    expect((JSON.parse(asJson.stdout()) as CliResult).data).toEqual(on);
  });

  test("off: says what can and can't be told from outside, and where an admin looks; exit 6", async () => {
    // The server's own not-found page, as a server without the routes answers.
    fl.fake.on(`GET ${TEST_ACCOUNTS_STATUS_PATH}`, () => new Response("<!DOCTYPE html><html><body>404</body></html>", { status: 404, headers: { "content-type": "text/html; charset=utf-8" } }));
    const io = newIo();
    expect(await run(["test-accounts", "status"], io.io)).toBe(ExitCode.NotSetUp);
    expect(io.stdout()).toContain("Off, as far as can be told from outside");
    expect(io.stdout()).toContain("ALLOW_TEST_ACCOUNTS_ON");
    expect(io.stdout()).toContain("Server Setup, under Checks");
    const asJson = newIo();
    expect(await run(["test-accounts", "status", "--json"], asJson.io)).toBe(ExitCode.NotSetUp);
    expect((JSON.parse(asJson.stdout()) as CliResult).data).toEqual({ on: false });
  });

  test("a key that may not ask is refused as everywhere else, not reported as off", async () => {
    fl.fake.on(`GET ${TEST_ACCOUNTS_STATUS_PATH}`, authed(() => json({ error: "This key lacks the api-clients scope." }, 403)));
    const io = newIo();
    expect(await run(["test-accounts", "status"], io.io)).toBe(ExitCode.KeyRefused);
    expect(io.stdout()).not.toContain("Off, as far");
  });
});

describe("firstline test-accounts rotate", () => {
  const answer = {
    server: "https://test.emr.example.org",
    label: "bot",
    accounts: [
      { id: "u1", email: "bot.triage1@testaccount.invalid", password: PW1 },
      { id: "u2", email: "bot.clinician1@testaccount.invalid", password: PW2 },
    ],
  };

  test("new passwords go to the --out file only, and the request names the set and the accounts", async () => {
    const posts: unknown[] = [];
    fl.fake.on(`POST ${TEST_ACCOUNTS_ROTATE_PATH}`, authed((_r, _u, body) => (posts.push(JSON.parse(body)), json(answer))));
    const file = join(outDir, "bot.json");
    const io = newIo();
    expect(await run(["test-accounts", "rotate", "--label", "bot", "--out", file], io.io)).toBe(ExitCode.Ok);
    expect(posts).toEqual([{ label: "bot" }]);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(answer);
    for (const text of [io.stdout(), io.stderr()]) {
      expect(text).not.toContain(PW1);
      expect(text).not.toContain(PW2);
    }
    expect(io.stdout()).toContain("New passwords for 2 accounts of \"bot\"");
    expect(io.stdout()).toContain("The old passwords and every session that was open have stopped working.");
    expect(io.stdout()).toContain("A sync token already handed out");
    // One account, by the part of its address after the label.
    expect(await run(["test-accounts", "rotate", "--label", "bot", "--only", "clinician1", "--out", file, "--force"], newIo().io)).toBe(ExitCode.Ok);
    expect(posts[1]).toEqual({ label: "bot", emails: ["bot.clinician1@testaccount.invalid"] });
    const jsonIo = newIo();
    expect(await run(["test-accounts", "rotate", "--label", "bot", "--out", file, "--force", "--json"], jsonIo.io)).toBe(ExitCode.Ok);
    expect(jsonIo.stdout()).not.toContain(PW1);
    expect(((JSON.parse(jsonIo.stdout()) as CliResult).data as { accounts: unknown[] }).accounts).toEqual([
      { id: "u1", email: "bot.triage1@testaccount.invalid" },
      { id: "u2", email: "bot.clinician1@testaccount.invalid" },
    ]);
  });

  test("without --out the passwords are shown once; an existing file is refused before any request", async () => {
    let posts = 0;
    fl.fake.on(`POST ${TEST_ACCOUNTS_ROTATE_PATH}`, authed(() => (posts++, json(answer))));
    const io = newIo();
    expect(await run(["test-accounts", "rotate", "--label", "bot"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain(PW1);
    const file = join(outDir, "there.json");
    writeFileSync(file, "x");
    expect(await run(["test-accounts", "rotate", "--label", "bot", "--out", file], newIo().io)).toBe(ExitCode.Usage);
    expect(await run(["test-accounts", "rotate"], newIo().io)).toBe(ExitCode.Usage);
    expect(await run(["test-accounts", "rotate", "--label", "bot", "--only", "bot.clinician1@testaccount.invalid"], newIo().io)).toBe(ExitCode.Usage);
    expect(posts).toBe(1);
  });

  test("someone else's set: --others asks for the label again, like remove", async () => {
    const posts: unknown[] = [];
    fl.fake.on(
      `GET ${TEST_ACCOUNTS_PATH}`,
      authed(() => json({ server: "https://test.emr.example.org", sets: [{ label: "bot", createdBy: "Omar Said", createdByKey: "ci", mine: false, kept: true, expired: false, expiresAt: null, createdAt: "2026-12-01T00:00:00.000Z", lastUsedAt: null, accounts: [], patientCount: 0 }] })),
    );
    fl.fake.on(`POST ${TEST_ACCOUNTS_ROTATE_PATH}`, authed((_r, _u, body) => (posts.push(JSON.parse(body)), json(answer))));
    const no = newIo({ tty: true, answers: ["nope"] });
    expect(await run(["test-accounts", "rotate", "--label", "bot", "--others"], no.io)).toBe(ExitCode.Failed);
    expect(no.stderr()).toContain("Omar Said (key ci)");
    expect(no.stderr()).toContain("Nothing was changed.");
    expect(posts).toEqual([]);
    const yes = newIo({ tty: true, answers: ["bot"] });
    expect(await run(["test-accounts", "rotate", "--label", "bot", "--others"], yes.io)).toBe(ExitCode.Ok);
    expect(posts).toEqual([{ label: "bot", others: true }]);
    expect(await run(["test-accounts", "rotate", "--label", "bot", "--others"], newIo().io)).toBe(ExitCode.Usage);
  });
});

describe("firstline test-accounts list and remove", () => {
  const set: TestAccountSetView = {
    label: "run-1",
    expiresAt: "2026-12-14T14:00:00.000Z",
    kept: false,
    expired: false,
    createdAt: "2026-12-14T12:00:00.000Z",
    createdBy: "Amira Haddad",
    createdByKey: "rig",
    mine: true,
    lastUsedAt: null,
    accounts: withoutPasswords(created()).accounts,
    patientCount: 4,
  };
  const theirs: TestAccountSetView = { ...set, label: "his-1", createdBy: "Omar Said", createdByKey: "ci", mine: false };
  const listOf = (sets: TestAccountSetView[]) => fl.fake.on(`GET ${TEST_ACCOUNTS_PATH}`, authed(() => json({ server: "https://test.emr.example.org", sets })));
  const removed = { labels: ["his-1"], skipped: [], accounts: 2, patients: 0, rows: { users: 2 }, files: { deleted: 0, failed: 0 } };

  test("list: who made each set, whether it is yours, and when it was last used", async () => {
    listOf([
      { ...set, lastUsedAt: "2026-12-14T12:30:00.000Z", accounts: set.accounts.map((a, i) => ({ ...a, lastUsedAt: i ? null : "2026-12-14T12:30:00.000Z" })) },
      theirs,
      { ...set, label: "bot", kept: true, expiresAt: null },
    ]);
    const io = newIo();
    expect(await run(["test-accounts", "list"], io.io)).toBe(ExitCode.Ok);
    const text = io.stdout();
    for (const s of [
      "run-1  (until 2026-12-14T14:00:00.000Z)",
      "by Amira Haddad (key rig) · yours",
      "by Omar Said (key ci) · not yours",
      "Last used 2026-12-14T12:30:00.000Z",
      "never used",
      "bot  (kept: no end)",
    ]) {
      expect(text).toContain(s);
    }
    // Per account: the one that signed in says when, the other says never.
    expect(text).toMatch(/run-1\.admin1@testaccount\.invalid .*last used 2026-12-14T12:30:00\.000Z/);
    expect(text).toMatch(/run-1\.clinician1@testaccount\.invalid .*never used/);
  });

  test("list --mine and --stale: fewer sets shown, the same request", async () => {
    const old = "2026-11-20T12:00:00.000Z";
    listOf([
      set,
      theirs,
      { ...set, label: "bot-old", kept: true, expiresAt: null, createdAt: old, lastUsedAt: old },
      { ...theirs, label: "left-over", expired: true, createdAt: old },
    ]);
    const labelsOf = async (argv: string[]) => {
      const io = newIo();
      expect(await run(["test-accounts", "list", "--json", ...argv], io.io)).toBe(ExitCode.Ok);
      return ((JSON.parse(io.stdout()) as CliResult).data as { sets: TestAccountSetView[] }).sets.map((x) => x.label);
    };
    expect(await labelsOf([])).toEqual(["run-1", "his-1", "bot-old", "left-over"]);
    expect(await labelsOf(["--mine"])).toEqual(["run-1", "bot-old"]);
    // The test's clock says 14 December: 24 days after the old ones were made and used.
    expect(await labelsOf(["--stale", "14d"])).toEqual(["bot-old", "left-over"]);
    expect(await labelsOf(["--stale", "30d"])).toEqual([]);
    expect(await labelsOf(["--stale", "14d", "--mine"])).toEqual(["bot-old"]);
    expect(await run(["test-accounts", "list", "--stale", "soon"], newIo().io)).toBe(ExitCode.Usage);
    const none = newIo();
    expect(await run(["test-accounts", "list", "--stale", "30d"], none.io)).toBe(ExitCode.Ok);
    expect(none.stdout()).toContain("No kept or expired set has gone unused for 30d");
  });

  test("remove says which sets of other people it left, and how to take them too", async () => {
    fl.fake.on(
      `POST ${TEST_ACCOUNTS_REMOVE_PATH}`,
      authed(() => json({ labels: ["run-1"], skipped: [{ label: "his-1", madeBy: "Omar Said (key ci)" }], accounts: 2, patients: 0, rows: { users: 2 }, files: { deleted: 0, failed: 0 } })),
    );
    const io = newIo();
    expect(await run(["test-accounts", "remove", "--expired"], io.io)).toBe(ExitCode.Ok);
    expect(io.stdout()).toContain("Left alone, made by other people: his-1 (Omar Said (key ci)).");
    expect(io.stdout()).toContain("--others");
  });

  test("remove --label of someone else's set: the server's refusal as it is, exit 3", async () => {
    const sentence = 'The set "his-1" was made by Omar Said (key ci), not by you. Ask them first, or remove it anyway with --others.';
    fl.fake.on(`POST ${TEST_ACCOUNTS_REMOVE_PATH}`, authed(() => json({ error: sentence }, 403)));
    const io = newIo();
    expect(await run(["test-accounts", "remove", "--label", "his-1"], io.io)).toBe(ExitCode.KeyRefused);
    expect(io.stderr()).toContain(sentence);
  });

  test("remove --label --others: the label is typed again, and only then is anything sent", async () => {
    const posts: unknown[] = [];
    listOf([set, theirs]);
    fl.fake.on(`POST ${TEST_ACCOUNTS_REMOVE_PATH}`, authed((_r, _u, body) => (posts.push(JSON.parse(body)), json(removed))));
    const wrong = newIo({ tty: true, answers: ["his-2"] });
    expect(await run(["test-accounts", "remove", "--label", "his-1", "--others"], wrong.io)).toBe(ExitCode.Failed);
    expect(wrong.stderr()).toContain("Nothing was removed.");
    expect(posts).toEqual([]);
    const right = newIo({ tty: true, answers: ["his-1"] });
    expect(await run(["test-accounts", "remove", "--label", "his-1", "--others"], right.io)).toBe(ExitCode.Ok);
    expect(right.stderr() + right.stdout()).toContain("Omar Said (key ci)");
    expect(posts).toEqual([{ label: "his-1", others: true }]);
    // No terminal: refused before any request unless --yes says so.
    expect(await run(["test-accounts", "remove", "--label", "his-1", "--others"], newIo().io)).toBe(ExitCode.Usage);
    expect(await run(["test-accounts", "remove", "--label", "his-1", "--others", "--yes"], newIo().io)).toBe(ExitCode.Ok);
    expect(posts).toHaveLength(2);
    // Your own set needs no typing, with or without --others.
    const own = newIo({ tty: true, answers: [] });
    expect(await run(["test-accounts", "remove", "--label", "run-1", "--others"], own.io)).toBe(ExitCode.Ok);
    expect(posts[2]).toEqual({ label: "run-1", others: true });
  });

  test("remove --expired --others: the other people's sets are named before the word is asked for", async () => {
    const posts: unknown[] = [];
    listOf([{ ...set, expired: true }, { ...theirs, expired: true }, { ...theirs, label: "his-running" }]);
    fl.fake.on(`POST ${TEST_ACCOUNTS_REMOVE_PATH}`, authed((_r, _u, body) => (posts.push(JSON.parse(body)), json(removed))));
    const no = newIo({ tty: true, answers: ["yes"] });
    expect(await run(["test-accounts", "remove", "--expired", "--others"], no.io)).toBe(ExitCode.Failed);
    expect(no.stderr() + no.stdout()).toContain("his-1  made by Omar Said (key ci)");
    expect(no.stderr() + no.stdout()).not.toContain("his-running");
    expect(posts).toEqual([]);
    const yes = newIo({ tty: true, answers: ["others"] });
    expect(await run(["test-accounts", "remove", "--expired", "--others"], yes.io)).toBe(ExitCode.Ok);
    expect(posts).toEqual([{ expired: true, others: true }]);
  });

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
      authed((_r, _u, body) => (posts.push(JSON.parse(body)), json({ labels: ["run-1"], skipped: [], accounts: 6, patients: 5, rows: { users: 6, patients: 5, notes: 2 }, files: { deleted: 1, failed: 0 } }))),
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
    fl.fake.on(`POST ${TEST_ACCOUNTS_REMOVE_PATH}`, authed(() => (posts++, json({ labels: [], skipped: [], accounts: 0, patients: 0, rows: {}, files: { deleted: 0, failed: 0 } }))));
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
