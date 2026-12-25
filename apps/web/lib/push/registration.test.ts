// apps/web/lib/push/registration.test.ts
// Registering with the push gateway, getting a new key, and registering on start, against a
// fake gateway (a fetch function) and a fake store. The real store and the real
// .well-known route are in settings.db.test.ts.
import { afterEach, describe, expect, test } from "bun:test";
import { resolvePushGatewayConfig, type PushGatewayConfig } from "./config";
import {
  ensureRegistered,
  installAddress,
  registerInstall,
  registerOnStart,
  REGISTER_ON_START_DELAY_MS,
  resetRegisterOnStartForTests,
  rotateKey,
  type RegistrationStore,
} from "./registration";

type Answer = { status: number; json?: unknown } | "down";

function harness(opts: { config?: Partial<PushGatewayConfig>; address?: string | null; answers?: Record<string, Answer> } = {}) {
  const calls: { url: string; body: unknown; auth: string | null; challengeOpen: string | null }[] = [];
  const state = {
    challenge: null as { token: string; expiresAt: Date } | null,
    key: null as string | null,
    installId: null as string | null,
    problems: [] as string[],
    saveKeyThrows: false,
  };
  const answers: Record<string, Answer> = {
    "/v1/installs/challenge": {
      status: 200,
      json: { challenge_id: "ch_1", token: "abcdef0123456789abcdef0123456789", path: "/.well-known/firstline-push/abcdef0123456789abcdef0123456789", expires_in_s: 600 },
    },
    "/v1/installs": { status: 201, json: { install_id: "in_7", key: "k-new-key-value" } },
    "/v1/installs/rotate": { status: 200, json: { key: "k-rotated-value" } },
    ...opts.answers,
  };
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const headers = (init.headers ?? {}) as Record<string, string>;
    calls.push({
      url,
      body: init.body ? JSON.parse(String(init.body)) : null,
      auth: headers.Authorization ?? null,
      challengeOpen: state.challenge?.token ?? null,
    });
    const a = answers[path];
    if (!a || a === "down") throw new TypeError("fetch failed");
    return Response.json(a.json ?? {}, { status: a.status });
  }) as unknown as typeof fetch;
  const store: RegistrationStore = {
    saveChallenge: async (token, expiresAt) => {
      state.challenge = { token, expiresAt };
    },
    clearChallenge: async () => {
      state.challenge = null;
    },
    saveKey: async (installId, key) => {
      if (state.saveKeyThrows) throw new Error("TOTP_ENCRYPTION_KEY must be set");
      state.key = key;
      if (installId) state.installId = installId;
    },
    recordProblem: async (p) => {
      state.problems.push(p);
    },
  };
  const config = { ...resolvePushGatewayConfig({ url: "http://gw.test" }, null), enabled: true, ...opts.config };
  const deps = {
    store,
    fetchImpl,
    config: async () => config as PushGatewayConfig,
    address: () => (opts.address === undefined ? "https://emr.example.org" : opts.address),
    now: () => new Date("2026-12-25T12:00:00Z"),
  };
  return { calls, state, deps };
}

describe("registerInstall", () => {
  test("happy path: challenge, the token is open while the gateway checks, key stored, challenge closed", async () => {
    const h = harness();
    const r = await registerInstall(h.deps);
    expect(r).toEqual({ ok: true, installId: "in_7" });
    expect(h.calls.map((c) => [c.url, c.body])).toEqual([
      ["http://gw.test/v1/installs/challenge", { address: "https://emr.example.org" }],
      ["http://gw.test/v1/installs", { challenge_id: "ch_1" }],
    ]);
    // While the gateway fetched /.well-known/..., the token was there to answer.
    expect(h.calls[1].challengeOpen).toBe("abcdef0123456789abcdef0123456789");
    expect([h.state.key, h.state.installId, h.state.challenge, h.state.problems]).toEqual([
      "k-new-key-value",
      "in_7",
      null,
      [],
    ]);
  });

  test("the challenge stays open at most 10 minutes, even if the gateway says longer", async () => {
    const h = harness({
      answers: {
        "/v1/installs/challenge": { status: 200, json: { challenge_id: "ch_1", token: "abcdef0123456789", expires_in_s: 7200 } },
        "/v1/installs": "down",
      },
    });
    let seen: Date | null = null;
    const save = h.deps.store.saveChallenge;
    h.deps.store.saveChallenge = async (t, at) => {
      seen = at;
      await save(t, at);
    };
    await registerInstall(h.deps);
    expect(seen!.toISOString()).toBe("2026-12-25T12:10:00.000Z");
    expect(h.state.challenge).toBeNull();
  });

  const failures: [string, Record<string, Answer>, string][] = [
    ["gateway down", { "/v1/installs/challenge": "down" }, "unreachable"],
    ["static mode (no registration)", { "/v1/installs/challenge": { status: 404, json: { error: "not_found" } } }, "closed"],
    ["bad address", { "/v1/installs/challenge": { status: 400, json: { error: "bad_request", detail: "https only" } } }, "bad_address"],
    ["rate limited", { "/v1/installs/challenge": { status: 429, json: {} } }, "rate_limited"],
    ["address taken", { "/v1/installs": { status: 409, json: { error: "address_taken" } } }, "address_taken"],
    ["check failed", { "/v1/installs": { status: 422, json: { error: "check_failed", detail: "the address answered 404, not 200" } } }, "check_failed"],
    ["challenge expired", { "/v1/installs": { status: 404, json: {} } }, "expired"],
    ["gateway gone mid-way", { "/v1/installs": "down" }, "unreachable"],
    ["answer without a key", { "/v1/installs": { status: 201, json: { install_id: "in_7" } } }, "bad_answer"],
    ["challenge answer without a token", { "/v1/installs/challenge": { status: 200, json: { challenge_id: "ch_1" } } }, "bad_answer"],
  ];
  test.each(failures)("%s: problem, no key, challenge closed", async (_name, answers, problem) => {
    const h = harness({ answers });
    const r = await registerInstall(h.deps);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.problem).toBe(problem as never);
    expect(h.state.key).toBeNull();
    expect(h.state.challenge).toBeNull();
    expect(h.state.problems).toEqual([`registration: ${problem}`]);
  });

  test("the gateway's reason for a failed check reaches the admin", async () => {
    const h = harness({ answers: { "/v1/installs": { status: 422, json: { error: "check_failed", detail: "the address answered 404, not 200" } } } });
    const r = await registerInstall(h.deps);
    expect(!r.ok && r.detail).toContain("the address answered 404, not 200");
  });

  test("no TOTP_ENCRYPTION_KEY to seal the key with: a problem, nothing stored", async () => {
    const h = harness();
    h.state.saveKeyThrows = true;
    const r = await registerInstall(h.deps);
    expect(!r.ok && r.problem).toBe("no_secret_key");
    expect(h.state.key).toBeNull();
  });

  test("a key in env: refused before any request", async () => {
    const h = harness({ config: { key: "k-env", keySource: "env" } });
    const r = await registerInstall(h.deps);
    expect(!r.ok && r.problem).toBe("env_key");
    expect(h.calls).toEqual([]);
  });

  test("no address of its own: refused before any request", async () => {
    const h = harness({ address: null });
    const r = await registerInstall(h.deps);
    expect(!r.ok && r.problem).toBe("no_address");
    expect(h.calls).toEqual([]);
  });

  test("two at once share one registration", async () => {
    const h = harness();
    const [a, b] = await Promise.all([registerInstall(h.deps), registerInstall(h.deps)]);
    expect(a).toEqual(b);
    expect(h.calls.filter((c) => c.url.endsWith("/challenge")).length).toBe(1);
  });
});

describe("rotateKey", () => {
  test("sends the current key, stores the new one", async () => {
    const h = harness({ config: { key: "k-old-key-value", keySource: "stored" } });
    expect(await rotateKey(h.deps)).toEqual({ ok: true });
    expect(h.calls.map((c) => [c.url, c.auth])).toEqual([["http://gw.test/v1/installs/rotate", "Bearer k-old-key-value"]]);
    expect(h.state.key).toBe("k-rotated-value");
  });

  test("refused: env key, no key yet, key unknown, static mode", async () => {
    const env = await rotateKey(harness({ config: { key: "k", keySource: "env" } }).deps);
    expect(!env.ok && env.problem).toBe("env_key");
    const none = await rotateKey(harness().deps);
    expect(!none.ok && none.problem).toBe("no_key");
    const unknown = await rotateKey(
      harness({ config: { key: "k", keySource: "stored" }, answers: { "/v1/installs/rotate": { status: 401, json: { error: "key" } } } }).deps,
    );
    expect(!unknown.ok && unknown.problem).toBe("key");
    const closed = await rotateKey(
      harness({ config: { key: "k", keySource: "stored" }, answers: { "/v1/installs/rotate": { status: 404, json: {} } } }).deps,
    );
    expect(!closed.ok && closed.problem).toBe("closed");
  });
});

describe("ensureRegistered and registerOnStart", () => {
  afterEach(() => resetRegisterOnStartForTests());

  test("only when push is on and there is no key", async () => {
    expect(await ensureRegistered(harness({ config: { enabled: false } }).deps)).toBeNull();
    expect(await ensureRegistered(harness({ config: { key: "k", keySource: "stored" } }).deps)).toBeNull();
    expect(await ensureRegistered(harness({ config: { storedKeyUnreadable: true } }).deps)).toBeNull();
    const h = harness();
    expect(await ensureRegistered(h.deps)).toEqual({ ok: true, installId: "in_7" });
  });

  test("scheduled once per process, after the start-up delay", async () => {
    const timers: number[] = [];
    let runs = 0;
    const fire: (() => void)[] = [];
    const opts = {
      setTimer: (fn: () => void, ms: number) => {
        timers.push(ms);
        fire.push(fn);
      },
      run: async () => {
        runs += 1;
      },
    };
    expect(registerOnStart(opts)).toBe(true);
    expect(registerOnStart(opts)).toBe(false);
    expect(timers).toEqual([REGISTER_ON_START_DELAY_MS]);
    fire.forEach((f) => f());
    await Promise.resolve();
    expect(runs).toBe(1);
  });
});

describe("installAddress", () => {
  test("NEXTAUTH_URL's origin; nothing when the address isn't set", () => {
    const saved = { a: process.env.NEXTAUTH_URL, b: process.env.NEXT_PUBLIC_SITE_URL };
    try {
      process.env.NEXTAUTH_URL = "https://emr.example.org/some/path/";
      process.env.NEXT_PUBLIC_SITE_URL = "";
      expect(installAddress()).toBe("https://emr.example.org");
      process.env.NEXTAUTH_URL = "";
      expect(installAddress()).toBeNull();
    } finally {
      for (const [k, v] of [["NEXTAUTH_URL", saved.a], ["NEXT_PUBLIC_SITE_URL", saved.b]] as const) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});
