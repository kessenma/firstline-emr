// `firstline notices send | kinds` against a fake Firstline: what is sent, what is printed, and
// what the CLI says for each refusal (test accounts off, not a test account, unknown kind, the
// kinds never sent, a missing patient, the once-a-minute limit, a key without the scope).
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ExitCode, type CliResult } from "@firstline/shared/cli";
import {
  NOTICES_PATH,
  NOTICE_KIND_IDS,
  NOTICES_NEVER_SENT,
  type NoticesSendResponse,
} from "@firstline/shared/notifications";
import { TEST_ACCOUNTS_OFF_MESSAGE } from "@firstline/shared/test-accounts";
import { COMMANDS, commandName } from "../commands";
import { commandHelp, mainHelp } from "../help";
import { run } from "../main";
import { PAIR_CODE_TYPED, json, startFirstline, tempConfig, testIo } from "../fakeServer.test";
import { kindLines, sendLines, sendRequest } from "./notices";

let fl: ReturnType<typeof startFirstline>;
let tmp: ReturnType<typeof tempConfig>;

function authed(handler: (req: Request, url: URL, body: string) => Response | Promise<Response>) {
  return (req: Request, url: URL, body: string) => (fl.bearerOk(req) ? handler(req, url, body) : json({ error: "Sign in first" }, 401));
}
function newIo(opts: Parameters<typeof testIo>[0] = {}) {
  return testIo({ ...opts, env: { FIRSTLINE_CONFIG: tmp.dir, ...(opts.env ?? {}) } });
}
const posts = () => fl.fake.calls.filter((c) => c.method === "POST" && c.path === NOTICES_PATH);

const ADMIN = "run-1.admin1@testaccount.invalid";
const CLIN = "run-1.clinician1@testaccount.invalid";
function answer(over: Partial<NoticesSendResponse> = {}): NoticesSendResponse {
  return {
    server: "https://test.emr.example.org",
    to: "run-1",
    accounts: [
      { email: ADMIN, kind: "triage", admin: true },
      { email: CLIN, kind: "clinician", admin: false },
    ],
    sent: [
      { kind: "account.approved", email: ADMIN, notificationId: "n1", redirectTo: null },
      { kind: "account.approved", email: CLIN, notificationId: "n2", redirectTo: null },
      { kind: "admin.new_signup", email: ADMIN, notificationId: "n3", redirectTo: "/admin?section=new-signups" },
    ],
    skipped: [
      { kind: "call.ringing", email: null, reason: NOTICES_NEVER_SENT["call.ringing"]! },
      { kind: "admin.new_signup", email: CLIN, reason: "goes to admins only (send it by its id to try it anyway)" },
      { kind: "patient.created", email: ADMIN, reason: "needs a patient of the set's own: make the set with --with-patients or --mission-shape" },
      { kind: "care_team.lead_conflict_admin", email: ADMIN, reason: "needs a patient of the set's own: make the set with --with-patients or --mission-shape" },
    ],
    ...over,
  };
}

beforeEach(async () => {
  tmp = tempConfig();
  fl = startFirstline({ scopes: ["notices:send"], now: () => new Date("2026-12-14T12:00:00.000Z") });
  expect(await run(["login", fl.server], newIo({ stdin: PAIR_CODE_TYPED }).io)).toBe(ExitCode.Ok);
});
afterEach(() => {
  fl.fake.stop();
  tmp.cleanup();
});

describe("the options, without a server", () => {
  test("a kind or all, and a test account's address or a set's label", () => {
    expect(sendRequest({ kind: "all", to: "run-1" })).toEqual({ kind: "all", to: "run-1" });
    expect(sendRequest({ kind: "call.missed", to: ` ${CLIN} ` })).toEqual({ kind: "call.missed", to: CLIN });
    expect(() => sendRequest({ kind: "call.exploded", to: "run-1" })).toThrow('Unknown kind "call.exploded". firstline notices kinds lists them.');
    expect(() => sendRequest({ kind: "all", to: "Run 1" })).toThrow("--to is a test account's e-mail address or the label");
  });

  test("the kinds never sent are refused before any request, with the reason", () => {
    for (const kind of Object.keys(NOTICES_NEVER_SENT)) {
      expect(() => sendRequest({ kind, to: "run-1" })).toThrow(`${kind} is not sent by this command`);
    }
    expect(() => sendRequest({ kind: "call.ringing", to: "run-1" })).toThrow("needs a live call");
  });

  test("help: both commands, the scope, where it works, what is never sent", () => {
    expect(mainHelp()).toContain("Test notices (test servers only):");
    const send = commandHelp(COMMANDS.find((c) => commandName(c) === "notices send")!);
    for (const text of ["notices:send", "ALLOW_TEST_ACCOUNTS_ON", "only to test accounts", "Test: ", "a call's ring", "--with-patients", "once a minute"]) {
      expect(send).toContain(text);
    }
    expect(commandHelp(COMMANDS.find((c) => commandName(c) === "notices kinds")!)).toContain("Needs no key.");
  });

  test("what send prints: per account, then what was skipped and why, grouped", () => {
    expect(sendLines(answer())).toEqual([
      "Sent 3 test notices to run-1 on https://test.emr.example.org.",
      `  ${ADMIN} (triage, admin): 2 sent`,
      `  ${CLIN} (clinician): 1 sent`,
      "Skipped:",
      `  call.ringing: ${NOTICES_NEVER_SENT["call.ringing"]}`,
      `  patient.created, care_team.lead_conflict_admin (${ADMIN}): needs a patient of the set's own: make the set with --with-patients or --mission-shape`,
      `  1 kind for another role (${CLIN}); --json lists them`,
      'Each message starts with "Test:". They go when the set is removed.',
    ]);
    const outside = answer({ sent: [{ kind: "admin.new_signup", email: CLIN, notificationId: "n1", redirectTo: null, outsideRole: true }], skipped: [] });
    expect(sendLines(outside)[2]).toBe(`  ${CLIN} (clinician): 1 sent, 1 that this role would not get`);
  });
});

describe("firstline notices send", () => {
  test("sends { kind, to } and prints the answer; --json gives it whole", async () => {
    fl.fake.on(`POST ${NOTICES_PATH}`, authed(() => json(answer())));
    const io = newIo();
    expect(await run(["notices", "send", "--kind", "all", "--to", "run-1"], io.io)).toBe(ExitCode.Ok);
    expect(JSON.parse(posts()[0].body)).toEqual({ kind: "all", to: "run-1" });
    expect(io.stdout()).toContain("Sent 3 test notices to run-1");
    const j = newIo();
    expect(await run(["notices", "send", "--kind", "all", "--to", "run-1", "--json"], j.io)).toBe(ExitCode.Ok);
    expect((JSON.parse(j.stdout()) as CliResult).data).toEqual(answer());
  });

  test("a server with test accounts off (its not-found page): said plainly, exit 6", async () => {
    fl.fake.on(`POST ${NOTICES_PATH}`, () => new Response("<!DOCTYPE html><html><body>404</body></html>", { status: 404, headers: { "content-type": "text/html" } }));
    const io = newIo();
    expect(await run(["notices", "send", "--kind", "all", "--to", "run-1"], io.io)).toBe(ExitCode.NotSetUp);
    expect(io.stderr()).toContain(TEST_ACCOUNTS_OFF_MESSAGE);
    expect(io.stdout()).toBe("");
  });

  test("the server's refusals come through with their exit codes", async () => {
    const answers: Array<[number, string, number]> = [
      [404, "amira@clinic.example is not a test account. Test notices go to test accounts only.", ExitCode.NotFound],
      [404, 'No set of test accounts on this server is labelled "run-9".', ExitCode.NotFound],
      [400, 'Unknown kind "case_list.newer". firstline notices kinds lists them.', ExitCode.Usage],
      [403, "This key may not send test notices. Make a new key that may, in Data exchange.", ExitCode.KeyRefused],
      [403, "A test account can't send notices to test accounts.", ExitCode.KeyRefused],
      [409, "Nothing was sent: patient.created needs a patient of the set's own: make the set with --with-patients or --mission-shape.", ExitCode.WrongState],
      [409, 'The time of the set "run-1" has run out: its accounts can\'t sign in to read a notice. Make a new set.', ExitCode.WrongState],
    ];
    for (const [status, error, exit] of answers) {
      fl.fake.on(`POST ${NOTICES_PATH}`, authed(() => json({ error }, status)));
      const io = newIo();
      expect(`${status}: ${await run(["notices", "send", "--kind", "all", "--to", "run-1"], io.io)}`).toBe(`${status}: ${exit}`);
      expect(io.stderr()).toContain(error);
    }
  });

  test("the once-a-minute limit: said at once (not waited out), exit 5", async () => {
    fl.fake.on(`POST ${NOTICES_PATH}`, authed(() => json({ error: "Too soon: --kind all goes to an account once a minute. Try again in 40 s." }, 429, { "Retry-After": "40" })));
    const io = newIo();
    expect(await run(["notices", "send", "--kind", "all", "--to", "run-1"], io.io)).toBe(ExitCode.WrongState);
    expect(posts()).toHaveLength(1);
    expect(io.stderr()).toContain("Try again in 40 s.");
    expect(io.stderr()).not.toContain("not answering");
  });

  test("refused here, before any request: an unknown kind, a kind never sent, a --to of the wrong shape", async () => {
    for (const argv of [
      ["--kind", "nope", "--to", "run-1"],
      ["--kind", "call.ringing", "--to", "run-1"],
      ["--kind", "all", "--to", "Run 1"],
    ]) {
      const io = newIo();
      expect(await run(["notices", "send", ...argv], io.io)).toBe(ExitCode.Usage);
    }
    expect(posts()).toHaveLength(0);
  });

  test("both options are needed", async () => {
    for (const argv of [["--kind", "all"], ["--to", "run-1"], []]) {
      expect(await run(["notices", "send", ...argv], newIo().io)).toBe(ExitCode.Usage);
    }
  });
});

describe("firstline notices kinds", () => {
  test("one line per kind, with what a tap opens and whether send sends it; no server asked", async () => {
    const calls = fl.fake.calls.length;
    const io = newIo();
    expect(await run(["notices", "kinds"], io.io)).toBe(ExitCode.Ok);
    expect(fl.fake.calls.length).toBe(calls);
    const lines = io.stdout().trim().split("\n");
    expect(lines).toEqual(kindLines());
    expect(lines).toHaveLength(NOTICE_KIND_IDS.length + 1);
    expect(io.stdout()).toMatch(/call\.ringing\s+screen:Call\s+never: needs a live call/);
    expect(io.stdout()).toMatch(/account\.approved\s+sheet:onboarding\s+yes/);
    const j = newIo();
    expect(await run(["notices", "kinds", "--json"], j.io)).toBe(ExitCode.Ok);
    expect(((JSON.parse(j.stdout()) as CliResult).data as { kinds: unknown[] }).kinds).toHaveLength(NOTICE_KIND_IDS.length);
  });
});
