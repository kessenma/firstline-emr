import { afterEach, describe, expect, test } from "bun:test";
import { ExitCode } from "@firstline/shared/cli";
import { HttpClient, backoffMs, exitCodeForStatus, messageFrom, retryAfterMs } from "./http";
import { CliError } from "./output";
import { json, startFake, testIo, type Fake } from "./fakeServer.test";
import { runtimeOf } from "./output";

let fake: Fake | null = null;
afterEach(() => {
  fake?.stop();
  fake = null;
});

function client(t: ReturnType<typeof testIo>, base: string, opts: { retryBudgetMs?: number; authorize?: (force: boolean) => Promise<string> } = {}) {
  const retries: string[] = [];
  const c = new HttpClient(base, runtimeOf(t.io), { ...opts, onRetry: (m) => void retries.push(m) });
  return { c, retries };
}

async function caught(p: Promise<unknown>): Promise<CliError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof CliError) return e;
    throw e;
  }
  throw new Error("expected a CliError");
}

describe("pure helpers", () => {
  test("Retry-After in seconds or as a date", () => {
    const now = new Date("2026-12-14T12:00:00.000Z");
    expect(retryAfterMs("3", now)).toBe(3000);
    expect(retryAfterMs("Mon, 14 Dec 2026 12:00:10 GMT", now)).toBe(10_000);
    expect(retryAfterMs(null, now)).toBeNull();
    expect(retryAfterMs("soon", now)).toBeNull();
  });
  test("backoff grows and is capped", () => {
    expect(backoffMs(1)).toBe(1000);
    expect(backoffMs(2)).toBe(2000);
    expect(backoffMs(10)).toBe(15_000);
  });
  test("status → exit code", () => {
    expect(exitCodeForStatus(400)).toBe(ExitCode.Usage);
    expect(exitCodeForStatus(401)).toBe(ExitCode.KeyRefused);
    expect(exitCodeForStatus(403)).toBe(ExitCode.KeyRefused);
    expect(exitCodeForStatus(404)).toBe(ExitCode.NotFound);
    expect(exitCodeForStatus(409)).toBe(ExitCode.WrongState);
    expect(exitCodeForStatus(413)).toBe(ExitCode.Usage);
    expect(exitCodeForStatus(501)).toBe(ExitCode.NotSetUp);
    expect(exitCodeForStatus(503)).toBe(ExitCode.NotSetUp);
    expect(exitCodeForStatus(418)).toBe(ExitCode.Failed);
  });
  test("error text: the route's error with details; the token route's description over its code", () => {
    expect(messageFrom(400, JSON.stringify({ error: "Bad file", details: ["line 3"] }))).toBe("Bad file (line 3)");
    const refused = { error: "invalid_client", error_description: "This key was revoked. Make a new key in Data exchange." };
    expect(messageFrom(401, JSON.stringify(refused))).toBe(refused.error_description);
    expect(messageFrom(401, JSON.stringify({ error: "invalid_client" }))).toBe("invalid_client");
    expect(messageFrom(502, "<html>proxy</html>")).toBe("Firstline answered 502");
  });
});

describe("HttpClient", () => {
  test("JSON in and out, error text from the route", async () => {
    fake = startFake({
      "POST /echo": (_r, _u, body) => json({ got: JSON.parse(body) }),
      "GET /gone": () => json({ error: "No such job", details: ["job-1"] }, 404),
    });
    const t = testIo();
    const { c } = client(t, fake.url);
    expect((await c.request<{ got: unknown }>("/echo", { method: "POST", json: { a: 1 } })).body).toEqual({ got: { a: 1 } });
    const e = await caught(c.request("/gone"));
    expect(e.exitCode).toBe(ExitCode.NotFound);
    expect(e.message).toBe("No such job (job-1)");
  });

  test("every refused status maps to its exit code", async () => {
    const cases: Array<[number, number]> = [
      [400, 2],
      [401, 3],
      [403, 3],
      [404, 4],
      [409, 5],
      [413, 2],
      [501, 6],
    ];
    fake = startFake();
    for (const [status] of cases) fake.on(`GET /s${status}`, () => json({ error: `answer ${status}` }, status));
    fake.on("GET /s503", () => json({ error: "FHIR_CONNECTION_KEY isn't set" }, 503));
    const t = testIo();
    const { c } = client(t, fake.url);
    for (const [status, code] of cases) expect((await caught(c.request(`/s${status}`))).exitCode).toBe(code as never);
    // A 503 from the app itself (JSON, no Retry-After) is "not set up", not retried.
    const e = await caught(c.request("/s503"));
    expect(e.exitCode).toBe(ExitCode.NotSetUp);
    expect(fake.calls.filter((x) => x.path === "/s503").length).toBe(1);
  });

  test("5xx is retried with backoff, then succeeds", async () => {
    let n = 0;
    fake = startFake({ "GET /flaky": () => (++n < 3 ? new Response("bad gateway", { status: 502 }) : json({ ok: true })) });
    const t = testIo();
    const { c, retries } = client(t, fake.url);
    expect((await c.request("/flaky")).body).toEqual({ ok: true });
    expect(t.sleeps).toEqual([1000, 2000]);
    expect(retries.length).toBe(2);
  });

  test("Retry-After on 503 and 429 is honoured", async () => {
    let n = 0;
    fake = startFake({
      "GET /busy": () => (++n === 1 ? new Response("", { status: 503, headers: { "Retry-After": "7" } }) : json({ ok: 1 })),
      "GET /slow": () => (n++ === 2 ? new Response("", { status: 429, headers: { "Retry-After": "4" } }) : json({ ok: 2 })),
    });
    const t = testIo();
    const { c } = client(t, fake.url);
    await c.request("/busy");
    await c.request("/slow");
    expect(t.sleeps).toEqual([7000, 4000]);
  });

  test("network errors and 5xx for 2 minutes end in exit 8", async () => {
    fake = startFake({ "GET /down": () => new Response("oops", { status: 500 }) });
    const t = testIo();
    const { c } = client(t, fake.url);
    const e = await caught(c.request("/down"));
    expect(e.exitCode).toBe(ExitCode.Unreachable);
    const waited = t.sleeps.reduce((a, b) => a + b, 0);
    expect(waited).toBe(120_000);
    expect(e.message).toContain("2 minutes");
  });

  test("a refused connection is retried, then exit 8", async () => {
    const gone = startFake();
    const url = gone.url;
    gone.stop();
    const t = testIo();
    const { c, retries } = client(t, url, { retryBudgetMs: 5000 });
    const e = await caught(c.request("/anything"));
    expect(e.exitCode).toBe(ExitCode.Unreachable);
    expect(retries.length).toBeGreaterThan(1);
  });

  test("a Retry-After longer than what is left waits only what is left", async () => {
    fake = startFake({ "GET /later": () => new Response("", { status: 503, headers: { "Retry-After": "600" } }) });
    const t = testIo();
    const { c } = client(t, fake.url, { retryBudgetMs: 10_000 });
    expect((await caught(c.request("/later"))).exitCode).toBe(ExitCode.Unreachable);
    expect(t.sleeps).toEqual([10_000]);
  });

  test("a POST that isn't safe to repeat is not retried after a 500", async () => {
    fake = startFake({ "POST /create": () => new Response("", { status: 500 }) });
    const t = testIo();
    const { c } = client(t, fake.url);
    expect((await caught(c.request("/create", { method: "POST", json: {}, idempotent: false }))).exitCode).toBe(ExitCode.Unreachable);
    expect(fake.calls.length).toBe(1);
  });

  test("the bearer token is sent, and a 401 refreshes it once", async () => {
    const seen: string[] = [];
    fake = startFake({
      "GET /me": (req) => {
        const auth = req.headers.get("authorization") ?? "";
        seen.push(auth);
        return auth === "Bearer flc_second" ? json({ ok: true }) : json({ error: "Token expired" }, 401);
      },
    });
    const t = testIo();
    const forced: boolean[] = [];
    const { c } = client(t, fake.url, {
      authorize: async (force) => {
        forced.push(force);
        return force ? "flc_second" : "flc_first";
      },
    });
    expect((await c.request("/me")).body).toEqual({ ok: true });
    expect(seen).toEqual(["Bearer flc_first", "Bearer flc_second"]);
    expect(forced).toEqual([false, true]);
  });

  test("a second 401 is exit 3 with the route's text", async () => {
    fake = startFake({ "GET /me": () => json({ error: "This key was revoked" }, 401) });
    const t = testIo();
    const { c } = client(t, fake.url, { authorize: async () => "flc_x" });
    const e = await caught(c.request("/me"));
    expect(e.exitCode).toBe(ExitCode.KeyRefused);
    expect(e.message).toBe("This key was revoked");
    expect(fake.calls.length).toBe(2);
  });

  test("Ctrl-C during a retry wait stops with an abort", async () => {
    fake = startFake({ "GET /down": () => new Response("", { status: 502 }) });
    const t = testIo({ onSleep: (_ms, n) => n === 2 && t.abort.abort() });
    const { c } = client(t, fake.url);
    let name = "";
    try {
      await c.request("/down");
    } catch (e) {
      name = (e as Error).name;
    }
    expect(name).toBe("AbortError");
    expect(t.sleeps.length).toBe(2);
  });
});
