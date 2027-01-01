// The update's hold (docs/features/medgemma, Builds and the model): the deploy token, the
// hold's state, the rate limit on wrong tokens and the route's answers. No database, no model.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { holdState, holdTokenConfigured, holdTokenMatches, processCommit, holdRateLimited, recordHoldFailure, _resetHoldFailures } from "./hold";
import { answerHold, type HoldRouteDeps } from "./holdRoute";
import { modelActivity, noteRequestEnd, noteRequestStart, _resetModelActivity } from "./activity";
import { chat } from "./client";

const T = new Date("2027-01-01T10:00:00.000Z");
const min = (n: number) => new Date(T.getTime() + n * 60_000);

describe("the hold's state", () => {
  const held = { holdUntil: min(20), holdReason: "update", holdCommit: "aaaaaaa" };

  test("no hold: not held", () => {
    expect(holdState({ holdUntil: null, holdReason: null, holdCommit: null }, T, "aaaaaaa")).toEqual({ held: false, ended: "none" });
  });

  test("taken by this version and not run out: held until then", () => {
    expect(holdState(held, T, "aaaaaaa")).toEqual({ held: true, until: min(20), reason: "update" });
  });

  test("its time ran out: ended", () => {
    expect(holdState(held, min(20), "aaaaaaa")).toEqual({ held: false, ended: "time" });
    expect(holdState(held, min(25), "aaaaaaa")).toEqual({ held: false, ended: "time" });
  });

  test("a process of another commit reads it: the new version is up, ended", () => {
    expect(holdState(held, T, "bbbbbbb")).toEqual({ held: false, ended: "new_version" });
    // A version with no known commit is another version too.
    expect(holdState(held, T, null)).toEqual({ held: false, ended: "new_version" });
  });

  test("a hold taken where no commit is known (a dev server) ends only on time", () => {
    const dev = { ...held, holdCommit: null };
    expect(holdState(dev, T, null)).toEqual({ held: true, until: min(20), reason: "update" });
    expect(holdState(dev, min(21), null)).toEqual({ held: false, ended: "time" });
  });
});

describe("this process's commit", () => {
  test("SOURCE_COMMIT first, then the image's build commit, short; else null", () => {
    expect(processCommit({ SOURCE_COMMIT: "ABCDEF0123456789", FIRSTLINE_BUILD_COMMIT: "1111111" })).toBe("abcdef0");
    expect(processCommit({ FIRSTLINE_BUILD_COMMIT: "1234567890" })).toBe("1234567");
    expect(processCommit({})).toBeNull();
  });
});

describe("the deploy token", () => {
  test("unset or blank: switched off, nothing matches", () => {
    expect(holdTokenConfigured(undefined)).toBe(false);
    expect(holdTokenConfigured("  ")).toBe(false);
    expect(holdTokenMatches("Bearer ", "")).toBe(false);
    expect(holdTokenMatches("Bearer anything", undefined)).toBe(false);
  });

  test("only the same token as a Bearer header matches", () => {
    expect(holdTokenConfigured("made-up-hold-token")).toBe(true);
    expect(holdTokenMatches("Bearer made-up-hold-token", "made-up-hold-token")).toBe(true);
    expect(holdTokenMatches("bearer  made-up-hold-token ", "made-up-hold-token")).toBe(true);
    expect(holdTokenMatches("Bearer made-up-hold-tokeN", "made-up-hold-token")).toBe(false);
    expect(holdTokenMatches("made-up-hold-token", "made-up-hold-token")).toBe(false);
    expect(holdTokenMatches(null, "made-up-hold-token")).toBe(false);
  });
});

describe("wrong tokens are limited per address", () => {
  afterEach(() => _resetHoldFailures());

  test("ten wrong tries in 15 minutes lock that address out until the window ends", () => {
    for (let i = 0; i < 9; i++) recordHoldFailure("10.0.0.9", T.getTime());
    expect(holdRateLimited("10.0.0.9", T.getTime())).toBe(false);
    recordHoldFailure("10.0.0.9", T.getTime());
    expect(holdRateLimited("10.0.0.9", T.getTime())).toBe(true);
    expect(holdRateLimited("10.0.0.8", T.getTime())).toBe(false);
    expect(holdRateLimited("10.0.0.9", min(16).getTime())).toBe(false);
  });
});

describe("the model's activity (is it asleep?)", () => {
  // The counts are shared by the whole process: other test files' chat calls leave them set.
  beforeEach(() => _resetModelActivity());
  afterEach(() => _resetModelActivity());

  test("never asked: idle", () => {
    expect(modelActivity(T.getTime())).toEqual({ inFlight: 0, lastEndedAt: null, idle: true });
  });

  test("a request in flight: not idle; idle 120 s after the last one ended", () => {
    noteRequestStart();
    expect(modelActivity(T.getTime()).idle).toBe(false);
    noteRequestEnd(T.getTime());
    expect(modelActivity(T.getTime() + 60_000)).toEqual({ inFlight: 0, lastEndedAt: T.getTime(), idle: false });
    expect(modelActivity(T.getTime() + 121_000).idle).toBe(true);
  });

  test("every chat request is counted, answered or failed", async () => {
    const c = { url: "http://model.test", apiKey: null, model: null };
    let inside = -1;
    const answer = async () => {
      inside = modelActivity().inFlight;
      return new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] }), { status: 200 });
    };
    await chat(c, { system: "s", user: "u", maxTokens: 5, timeoutMs: 1000 }, answer);
    expect(inside).toBe(1);
    expect(modelActivity().inFlight).toBe(0);
    expect(modelActivity().lastEndedAt).not.toBeNull();
    _resetModelActivity();
    await expect(chat(c, { system: "s", user: "u", maxTokens: 5, timeoutMs: 1000 }, async () => new Response("no", { status: 500 }))).rejects.toThrow();
    expect(modelActivity().inFlight).toBe(0);
    expect(modelActivity().lastEndedAt).not.toBeNull();
  });
});

function deps(over: Partial<HoldRouteDeps> = {}): HoldRouteDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    configured: "made-up-hold-token",
    now: () => T,
    start: async (req) => {
      calls.push(`start ${req.minutes} ${req.reason}`);
      return new Date(T.getTime() + req.minutes * 60_000);
    },
    end: async () => {
      calls.push("end");
    },
    status: async () => ({ held: true, until: min(30).toISOString(), running: false, idle: true, lastRequestEndedAt: null }),
    ...over,
  };
}
const ok = "Bearer made-up-hold-token";

describe("the route's answers (POST, DELETE, GET /api/medgemma/hold)", () => {
  afterEach(() => _resetHoldFailures());

  test("no token configured: 404 for every method, nothing runs", async () => {
    const d = deps({ configured: "" });
    for (const method of ["GET", "POST", "DELETE"] as const) {
      expect((await answerHold({ method, authorization: ok, client: "a", body: null }, d)).status).toBe(404);
    }
    expect(d.calls).toEqual([]);
  });

  test("a wrong or missing token: 401, and it counts toward the limit", async () => {
    const d = deps();
    const r = await answerHold({ method: "POST", authorization: "Bearer nope", client: "a", body: null }, d);
    expect(r.status).toBe(401);
    expect(d.calls).toEqual([]);
    for (let i = 0; i < 9; i++) await answerHold({ method: "GET", authorization: null, client: "a", body: null }, d);
    const locked = await answerHold({ method: "POST", authorization: ok, client: "a", body: null }, d);
    expect(locked.status).toBe(429);
    expect(d.calls).toEqual([]);
  });

  test("POST starts a hold of at most 30 minutes and answers until when", async () => {
    const d = deps();
    const r = await answerHold({ method: "POST", authorization: ok, client: "a", body: { minutes: 90, reason: "deploy web" } }, d);
    expect(r).toEqual({ status: 200, body: { held: true, until: min(30).toISOString() } });
    expect(d.calls).toEqual(["start 30 deploy web"]);
  });

  test("POST with a body it can't take: 400, no hold", async () => {
    const d = deps();
    const r = await answerHold({ method: "POST", authorization: ok, client: "a", body: { minutes: "all" } }, d);
    expect(r.status).toBe(400);
    expect(d.calls).toEqual([]);
  });

  test("DELETE ends it", async () => {
    const d = deps();
    expect(await answerHold({ method: "DELETE", authorization: ok, client: "a", body: null }, d)).toEqual({ status: 200, body: { held: false } });
    expect(d.calls).toEqual(["end"]);
  });

  test("GET says held or not and whether the model is idle, nothing about patients", async () => {
    const r = await answerHold({ method: "GET", authorization: ok, client: "a", body: null }, deps());
    expect(r.status).toBe(200);
    expect(Object.keys(r.body as object).sort()).toEqual(["held", "idle", "lastRequestEndedAt", "running", "until"]);
  });
});
