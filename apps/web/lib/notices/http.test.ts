// apps/web/lib/notices/http.test.ts
//
// `firstline notices send`'s route (POST /api/cli/notices) with everything behind it faked: off
// answers as an address without a route before anyone is looked at; then the caller; then the
// request; then the accounts, the limit and the plan; and what is handed to the real send path.
// Every refusal has its test. The database fake throws when touched unless a test gives one.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  NOTICES_NEVER_SENT,
  NOTICES_PATH,
  NOTICES_SCOPE,
  NOTICE_KIND_IDS,
  NOTICE_TEST_PREFIX,
  noticeKind,
  noticeKindsFor,
  type NoticeKindId,
  type NoticesSendResponse,
} from "@firstline/shared/notifications";
import { CLI_SCOPES } from "@firstline/shared/cli";
import { demoDecision } from "@/lib/demo/policy";
import { TestAccountsRefusal } from "@/lib/testAccounts/create";
import { NOTICES_NO_ROUTE_PATH, NOTICES_NO_ROUTE_SEGMENT, NOTICES_SEGMENT, standInFor } from "@/lib/testAccounts/paths";
import { answerAsNoRoute } from "@/lib/testAccounts/noRoute";
import { otherNoticesMethod, sendNoticesRoute, type NoticesDeps } from "./http";
import { NoticeLimiter } from "./limit";
import { planNotices, type NoticeTarget } from "./plan";
import { extraPushData, pushOnlyOptions, resolveTargets, rowSendOptions, type NoticesDb, type Senders } from "./send";

const WEB = join(import.meta.dir, "..", "..");
const BASE = "https://test.emr.example.org";
const TOKEN = "flc_" + "made-up";
// Made-up ids.
const ADMIN = "00000000-0000-4000-8000-0000000000a1";
const CLIN = "00000000-0000-4000-8000-0000000000c1";
const PATIENT = "00000000-0000-4000-8000-0000000000b1";
const MISSION = "00000000-0000-4000-8000-0000000000d1";
const THREAD = "00000000-0000-4000-8000-0000000000e1";

const admin = (refs: NoticeTarget["refs"] = {}): NoticeTarget => ({
  userId: ADMIN,
  email: "run-1.admin1@testaccount.invalid",
  kind: "triage",
  admin: true,
  refs,
});
const clinician = (refs: NoticeTarget["refs"] = {}): NoticeTarget => ({
  userId: CLIN,
  email: "run-1.clinician1@testaccount.invalid",
  kind: "clinician",
  admin: false,
  refs,
});
const full = { patientId: PATIENT, missionId: MISSION, threadId: THREAD };

interface Captured {
  sends: Parameters<Senders["send"]>[0][];
  delivers: Parameters<Senders["deliver"]>[0][];
}

function deps(over: Partial<NoticesDeps> & { calls?: string[]; targets?: NoticeTarget[]; captured?: Captured } = {}): Partial<NoticesDeps> {
  const calls = over.calls ?? [];
  const captured = over.captured ?? { sends: [], delivers: [] };
  const targets = over.targets ?? [admin(full), clinician(full)];
  return {
    on: () => true,
    db: async () => {
      calls.push("db");
      return {} as NoticesDb;
    },
    noRoute: async (request) => {
      calls.push(`noRoute ${request.method}`);
      return new Response("not found page", { status: 404, headers: { "content-type": "text/html" } });
    },
    verify: async (_token, scope) => {
      calls.push(`verify ${scope}`);
      return { userId: "caller-1", keyId: "k1", keyName: "ci", scopes: [NOTICES_SCOPE] };
    },
    refuseCaller: async () => {
      calls.push("refuseCaller");
    },
    resolve: async (_db, to) => {
      calls.push(`resolve ${to}`);
      return { ok: true, to, targets };
    },
    senders: {
      send: async (options) => {
        captured.sends.push(options);
        return { notification: { id: `n${captured.sends.length}` } };
      },
      deliver: async (options) => {
        captured.delivers.push(options);
        return {};
      },
    },
    limiter: new NoticeLimiter(),
    now: () => new Date("2026-12-30T12:00:00.000Z"),
    ...over,
  };
}

const post = (body: unknown, headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` }) =>
  new Request(BASE + NOTICES_PATH, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

async function errorOf(res: Response): Promise<string> {
  return ((await res.json()) as { error: string }).error;
}

describe("switched off (test accounts are off on this server)", () => {
  test("every method answers as an address without a route, before the caller or the database is looked at", async () => {
    const calls: string[] = [];
    const off = deps({ on: () => false, calls });
    const answers = [
      await sendNoticesRoute(post({ kind: "all", to: "run-1" }), off),
      await sendNoticesRoute(post({ kind: "all", to: "run-1" }, {}), off),
      await otherNoticesMethod(new Request(BASE + NOTICES_PATH, { method: "GET" }), off),
      await otherNoticesMethod(new Request(BASE + NOTICES_PATH, { method: "DELETE" }), off),
    ];
    for (const answer of answers) {
      expect(answer.status).toBe(404);
      expect(await answer.text()).toBe("not found page");
    }
    expect(calls).toEqual(["noRoute POST", "noRoute POST", "noRoute GET", "noRoute DELETE"]);
  });

  test("the route file declares every method and only hands on to lib/notices/http.ts", () => {
    const text = readFileSync(join(WEB, "app/api/cli/notices/route.ts"), "utf8");
    for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      expect(`${method}: ${text.includes(`export function ${method}(`)}`).toBe(`${method}: true`);
    }
    expect(text).not.toContain("@/db");
  });

  test("its stand-in has no route, never gets one, and is as long as its own name", () => {
    expect(NOTICES_NO_ROUTE_PATH).toBe("/api/cli/no-such");
    expect(existsSync(join(WEB, "app", "api", "cli", NOTICES_NO_ROUTE_SEGMENT))).toBe(false);
    expect(NOTICES_NO_ROUTE_SEGMENT.length).toBe(NOTICES_SEGMENT.length);
    expect(standInFor(NOTICES_PATH)).toEqual({ path: "/api/cli/no-such", standIn: "no-such", asked: "notices" });
    expect(standInFor("/api/cli/noticesx").path).toBe("/api/cli/no-such-route");
    // The test accounts keep theirs.
    expect(standInFor("/api/cli/test-accounts/remove")).toEqual({ path: "/api/cli/no-such-route/remove", standIn: "no-such-route", asked: "test-accounts" });
  });

  test("a demo server's own rules treat it like any address without a route", () => {
    for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      expect(`${method}: ${demoDecision(method, NOTICES_PATH)}`).toBe(`${method}: ${demoDecision(method, NOTICES_NO_ROUTE_PATH)}`);
      expect(`${method}: ${demoDecision(method, NOTICES_PATH)}`).toBe(`${method}: ${demoDecision(method, "/api/cli/some-other-unknown")}`);
    }
  });

  test("the answer is this server's own for the stand-in, with the asked name put back", async () => {
    const seen: string[] = [];
    const fake = (async (input: URL | string) => {
      seen.push(String(input));
      return new Response('<html>"c":["","api","cli","no-such"]</html>', { status: 404, headers: { "content-type": "text/html" } });
    }) as unknown as typeof fetch;
    const answer = await answerAsNoRoute(post({ kind: "all", to: "run-1" }), { fetch: fake, origin: "http://127.0.0.1:3999" });
    expect(seen).toEqual(["http://127.0.0.1:3999/api/cli/no-such"]);
    expect(await answer.text()).toBe('<html>"c":["","api","cli","notices"]</html>');
  });
});

describe("switched on: who may call", () => {
  test("no command-line token: 401, whatever else is sent", async () => {
    for (const headers of [{}, { authorization: "Bearer not-a-cli-token" }, { cookie: "next-auth.session-token=x" }]) {
      const answer = await sendNoticesRoute(post({ kind: "all", to: "run-1" }, headers), deps());
      expect(answer.status).toBe(401);
      expect(answer.headers.get("cache-control")).toBe("no-store");
    }
  });

  test("the token is checked for the notices:send scope, a scope of its own", async () => {
    const calls: string[] = [];
    await sendNoticesRoute(post({ kind: "all", to: "run-1" }), deps({ calls }));
    expect(calls[0]).toBe("verify notices:send");
    expect(CLI_SCOPES).toContain(NOTICES_SCOPE);
  });

  test("a key without the scope: 403 with the check's words, nothing read", async () => {
    const calls: string[] = [];
    const answer = await sendNoticesRoute(
      post({ kind: "all", to: "run-1" }),
      deps({ calls, verify: async () => ({ refused: "forbidden", message: "This key may not send test notices." }) }),
    );
    expect(answer.status).toBe(403);
    expect(await errorOf(answer)).toBe("This key may not send test notices.");
    expect(calls).toEqual([]);
  });

  test("a test account's key (or one made by a test account): 403", async () => {
    const answer = await sendNoticesRoute(
      post({ kind: "all", to: "run-1" }),
      deps({
        refuseCaller: async () => {
          throw new TestAccountsRefusal(403, "A test account can't send notices to test accounts.");
        },
      }),
    );
    expect(answer.status).toBe(403);
    expect(await errorOf(answer)).toBe("A test account can't send notices to test accounts.");
  });
});

describe("switched on: the request", () => {
  test("a body that isn't { kind, to }: 400 before the database is asked", async () => {
    for (const body of ["{", [], {}, { kind: "all" }, { to: "run-1" }, { kind: "all", to: "" }, { kind: "all", to: "run-1", password: "x" }, { kind: 3, to: "run-1" }]) {
      const calls: string[] = [];
      const answer = await sendNoticesRoute(post(body), deps({ calls }));
      expect(`${JSON.stringify(body)}: ${answer.status}`).toBe(`${JSON.stringify(body)}: 400`);
      expect(calls).not.toContain("db");
    }
  });

  test("an unknown kind: 400, naming it and where the list is", async () => {
    const answer = await sendNoticesRoute(post({ kind: "patient.exploded", to: "run-1" }), deps());
    expect(answer.status).toBe(400);
    expect(await errorOf(answer)).toBe('Unknown kind "patient.exploded". firstline notices kinds lists them.');
  });

  test("the kinds it never sends, asked for by id: 400 with the reason", async () => {
    expect(Object.keys(NOTICES_NEVER_SENT).sort()).toEqual(["admin.announcement", "call.ringing", "call.stopped", "push.test"]);
    for (const kind of Object.keys(NOTICES_NEVER_SENT)) {
      const calls: string[] = [];
      const answer = await sendNoticesRoute(post({ kind, to: "run-1" }), deps({ calls }));
      expect(answer.status).toBe(400);
      expect(await errorOf(answer)).toContain(`${kind} is not sent by this command`);
      expect(calls).not.toContain("db");
    }
    const ring = await sendNoticesRoute(post({ kind: "call.ringing", to: "run-1" }), deps());
    expect(await errorOf(ring)).toContain("needs a live call");
  });

  test("the accounts' refusal is handed on as it is (not a test account, no such set, time run out)", async () => {
    for (const [status, error] of [
      [404, "amira@clinic.example is not a test account. Test notices go to test accounts only."],
      [404, 'No set of test accounts on this server is labelled "run-9".'],
      [409, 'The time of the set "run-1" has run out: its accounts can\'t sign in to read a notice. Make a new set.'],
      [400, "--to is a test account's e-mail address or the label of a set of test accounts."],
    ] as const) {
      const answer = await sendNoticesRoute(post({ kind: "all", to: "x" }), deps({ resolve: async () => ({ ok: false, status, error }) }));
      expect(answer.status).toBe(status);
      expect(await errorOf(answer)).toBe(error);
    }
  });
});

describe("switched on: what is sent", () => {
  test("--kind all: each account gets one of each kind its role gets, through the real send path", async () => {
    const captured: Captured = { sends: [], delivers: [] };
    const answer = await sendNoticesRoute(post({ kind: "all", to: "run-1" }), deps({ captured }));
    expect(answer.status).toBe(200);
    const body = (await answer.json()) as NoticesSendResponse;
    expect(body.to).toBe("run-1");
    expect(body.accounts).toEqual([
      { email: admin().email, kind: "triage", admin: true },
      { email: clinician().email, kind: "clinician", admin: false },
    ]);
    const never = Object.keys(NOTICES_NEVER_SENT);
    for (const t of [admin(full), clinician(full)]) {
      const got = body.sent.filter((s) => s.email === t.email).map((s) => s.kind);
      expect(got).toEqual(noticeKindsFor(t).filter((k) => !never.includes(k)));
      expect(body.sent.filter((s) => s.email === t.email && s.outsideRole)).toEqual([]);
    }
    // Every message says it is a test; every row goes to the one account it is for.
    for (const options of captured.sends) {
      expect(options.message.startsWith(NOTICE_TEST_PREFIX)).toBe(true);
      expect(options.recipientIds).toHaveLength(1);
      expect(options.sourceId).toBe("caller-1");
    }
    // The one kind with no row (a patient's Telegram message) goes through lib/delivery.
    expect(captured.delivers.map((d) => d.userIds)).toEqual([[ADMIN], [CLIN]]);
    expect(captured.sends.length + captured.delivers.length).toBe(body.sent.length);
    // The kinds never sent are skipped once each, for everyone.
    for (const kind of never) expect(body.skipped).toContainEqual({ kind, email: null, reason: NOTICES_NEVER_SENT[kind as NoticeKindId]! });
    // A kind that doesn't fit a role is skipped for that account, with who it goes to.
    expect(body.skipped).toContainEqual({ kind: "admin.new_signup", email: clinician().email, reason: "goes to admins only (send it by its id to try it anyway)" });
  });

  test("--kind all without a patient, a mission or a staff chat: those kinds are skipped with what to do", async () => {
    const body = (await (await sendNoticesRoute(post({ kind: "all", to: "run-1" }), deps({ targets: [clinician({})] }))).json()) as NoticesSendResponse;
    const reasons = new Map(body.skipped.filter((s) => s.email).map((s) => [s.kind, s.reason]));
    expect(reasons.get("patient.prescription_cancelled")).toContain("--with-patients");
    expect(reasons.get("anesthesia.lead_marked")).toContain("--mission-shape");
    expect(reasons.get("messages.staff_message")).toContain("staff chat");
    // A link that works without a patient still goes.
    expect(body.sent.map((s) => s.kind)).toContain("patient.specialty_case");
    expect(body.sent.map((s) => s.kind)).toContain("patient.telegram_message");
    expect(body.sent.find((s) => s.kind === "patient.telegram_message")?.redirectTo).toBe("/patient-dashboard");
  });

  test("one kind by its id: sent even outside the role, and said so", async () => {
    const captured: Captured = { sends: [], delivers: [] };
    const body = (await (await sendNoticesRoute(post({ kind: "admin.new_signup", to: clinician().email }), deps({ captured, targets: [clinician(full)] }))).json()) as NoticesSendResponse;
    expect(body.sent).toEqual([{ kind: "admin.new_signup", email: clinician().email, notificationId: "n1", redirectTo: "/admin?section=new-signups", outsideRole: true }]);
    expect(captured.sends[0]).toMatchObject({
      type: "new_user_signup",
      message: NOTICE_TEST_PREFIX + noticeKind("admin.new_signup").sample.message,
      recipientIds: [CLIN],
      redirectTo: "/admin?section=new-signups",
      external: true,
      pushData: { type: "new_user_signup" },
    });
  });

  test("one kind whose link needs a patient the set hasn't: 409, nothing sent, what to do", async () => {
    const captured: Captured = { sends: [], delivers: [] };
    const answer = await sendNoticesRoute(post({ kind: "patient.created", to: "run-1" }), deps({ captured, targets: [admin({})] }));
    expect(answer.status).toBe(409);
    expect(await errorOf(answer)).toBe(
      "Nothing was sent: patient.created needs a patient of the set's own: make the set with --with-patients or --mission-shape.",
    );
    expect(captured.sends).toEqual([]);
  });

  test("a patient notice points at the set's own patient, with the row about it", async () => {
    const captured: Captured = { sends: [], delivers: [] };
    await sendNoticesRoute(post({ kind: "patient.prescription_cancelled", to: "run-1" }), deps({ captured, targets: [clinician(full)] }));
    expect(captured.sends[0]).toMatchObject({ patientId: PATIENT, redirectTo: `/patient/${PATIENT}?section=medications`, category: "patient_action" });
  });
});

describe("switched on: the limit", () => {
  test("--kind all once a minute per account: 429 with Retry-After, then again after the minute", async () => {
    const limiter = new NoticeLimiter();
    let now = new Date("2026-12-30T12:00:00.000Z");
    const d = deps({ limiter, now: () => now });
    expect((await sendNoticesRoute(post({ kind: "all", to: "run-1" }), d)).status).toBe(200);
    now = new Date("2026-12-30T12:00:20.000Z");
    const again = await sendNoticesRoute(post({ kind: "all", to: "run-1" }), d);
    expect(again.status).toBe(429);
    expect(again.headers.get("retry-after")).toBe("40");
    expect(await errorOf(again)).toBe("Too soon: --kind all goes to an account once a minute. Try again in 40 s.");
    // Single kinds have their own, wider limit.
    expect((await sendNoticesRoute(post({ kind: "account.approved", to: "run-1" }), d)).status).toBe(200);
    now = new Date("2026-12-30T12:01:00.000Z");
    expect((await sendNoticesRoute(post({ kind: "all", to: "run-1" }), d)).status).toBe(200);
  });

  test("single kinds: 20 a minute per account", () => {
    const limiter = new NoticeLimiter();
    const at = (s: number) => new Date(Date.UTC(2026, 11, 30, 12, 0, s));
    for (let i = 0; i < 20; i++) {
      expect(limiter.wait("single", [CLIN], at(i))).toBeNull();
      limiter.take("single", [CLIN], at(i));
    }
    expect(limiter.wait("single", [CLIN], at(30))).toBe(30);
    expect(limiter.wait("single", [ADMIN], at(30))).toBeNull();
    expect(limiter.wait("single", [CLIN], at(60))).toBeNull();
  });

  test("a refused request uses nothing of the limit", async () => {
    const limiter = new NoticeLimiter();
    await sendNoticesRoute(post({ kind: "patient.created", to: "run-1" }), deps({ limiter, targets: [admin({})] }));
    expect(limiter.wait("single", [ADMIN], new Date("2026-12-30T12:00:01.000Z"))).toBeNull();
  });
});

describe("the accounts --to names (send.ts against a fake database)", () => {
  /** Answers each query in turn with the next rows given. */
  function fakeDb(...answers: unknown[][]): NoticesDb & { asked: number } {
    const db = {
      asked: 0,
      execute: async () => {
        const rows = answers[db.asked] ?? [];
        db.asked++;
        return { rows };
      },
    };
    return db as unknown as NoticesDb & { asked: number };
  }
  const now = new Date("2026-12-30T12:00:00.000Z");
  const row = (over: Record<string, unknown> = {}) => ({
    id: CLIN,
    email: "run-1.clinician1@testaccount.invalid",
    account_type: "Clinician",
    admin: false,
    label: "run-1",
    expires_at: "2026-12-30T14:00:00.000Z",
    ...over,
  });

  test("an address that isn't a test account's: refused before the database is asked", async () => {
    const db = fakeDb();
    expect(await resolveTargets(db, "amira@clinic.example", now)).toEqual({
      ok: false,
      status: 404,
      error: "amira@clinic.example is not a test account. Test notices go to test accounts only.",
    });
    expect(db.asked).toBe(0);
  });

  test("text that is neither an address nor a label: 400", async () => {
    expect(await resolveTargets(fakeDb(), "Run 1!", now)).toMatchObject({ ok: false, status: 400 });
  });

  test("a test account's address or a label nobody has: 404", async () => {
    expect(await resolveTargets(fakeDb([]), "run-1.triage9@testaccount.invalid", now)).toMatchObject({ ok: false, status: 404 });
    expect(await resolveTargets(fakeDb([]), "run-9", now)).toEqual({ ok: false, status: 404, error: 'No set of test accounts on this server is labelled "run-9".' });
  });

  test("accounts whose time has run out: 409", async () => {
    expect(await resolveTargets(fakeDb([row({ expires_at: "2026-12-30T11:00:00.000Z" })]), "run-1", now)).toMatchObject({ ok: false, status: 409 });
  });

  test("a live account: its role and its own records", async () => {
    const got = await resolveTargets(fakeDb([row(), row({ id: ADMIN, email: "run-1.admin1@testaccount.invalid", account_type: "Triage", admin: true, expires_at: null })], [{ id: PATIENT }], [{ id: MISSION }], [], [], [], [{ id: THREAD }]), "run-1", now);
    expect(got).toEqual({
      ok: true,
      to: "run-1",
      targets: [
        { userId: CLIN, email: "run-1.clinician1@testaccount.invalid", kind: "clinician", admin: false, refs: { patientId: PATIENT, missionId: MISSION, threadId: null, email: "run-1.clinician1@testaccount.invalid" } },
        { userId: ADMIN, email: "run-1.admin1@testaccount.invalid", kind: "triage", admin: true, refs: { patientId: null, missionId: null, threadId: THREAD, email: "run-1.admin1@testaccount.invalid" } },
      ],
    });
  });
});

describe("what each kind hands to the send path", () => {
  test("every kind with a row: its catalog type, link, category and push type", () => {
    const plan = planNotices("all", [{ ...admin(full), kind: "clinician" }]);
    expect(plan.send.length).toBeGreaterThan(40);
    for (const p of plan.send) {
      const entry = noticeKind(p.kind);
      if (entry.store !== "notifications") continue;
      const o = rowSendOptions(p, "caller-1");
      expect(o.type).toBe(entry.rowType!);
      expect(o.redirectTo).toBe(p.link);
      expect(o.category ?? null).toBe(entry.category);
      expect(o.external).toBe(entry.pushDataType !== null);
      expect((o.pushData as { type?: string } | undefined)?.type ?? null).toBe(entry.pushDataType);
    }
  });

  test("My cases and anesthesia notices carry their kind and mission, as their senders' do", () => {
    expect(extraPushData("case_list.put_on", MISSION)).toEqual({ kind: "put_on", missionId: MISSION });
    expect(extraPushData("anesthesia.request_asked", null)).toEqual({ kind: "request_asked", missionId: "org" });
    expect(extraPushData("mission.updated", MISSION)).toEqual({ missionId: MISSION });
    expect(extraPushData("admin.feedback", MISSION)).toEqual({});
  });

  test("a patient's Telegram message: push and staff bot only, as a test", () => {
    const [p] = planNotices("patient.telegram_message", [clinician(full)]).send;
    const o = pushOnlyOptions(p, "caller-1");
    expect(o).toMatchObject({ userIds: [CLIN], category: "patient_message", kind: "patient_message", targetPath: `/patient/${PATIENT}`, data: { type: "patient_message", patientId: PATIENT } });
    expect(o.body.startsWith(NOTICE_TEST_PREFIX)).toBe(true);
  });

  test("every kind is either sendable or listed with a reason", () => {
    for (const kind of NOTICE_KIND_IDS) {
      const plan = planNotices(kind, [{ ...admin(full), kind: "clinician" }]);
      expect(`${kind}: ${plan.send.length + plan.skipped.length}`).toBe(`${kind}: 1`);
    }
  });
});
