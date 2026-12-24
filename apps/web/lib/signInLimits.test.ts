// The one limit on sign-in tries (lib/signInLimits.ts), counted in memory:
// the rule's numbers, waits that grow, the lock, giving a try back, clearing,
// client addresses only when switched on, and codes and proofs accepted once.
// The same rules over Postgres: signInLimits.db.test.ts.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";

type Limits = typeof import("./signInLimits");
let L: Limits;
let store: ReturnType<Limits["memorySignInLimitStore"]>;

const ACCOUNT = "aaaaaaaa-1111-4111-8111-111111111111";
const OTHER = "bbbbbbbb-2222-4222-8222-222222222222";
const T0 = new Date("2026-12-24T09:00:00Z");
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);
const NOTE = { path: "web", factor: "password" } as const;
const SETTINGS = ["SIGN_IN_FREE_TRIES", "SIGN_IN_MAX_WAIT_MINUTES", "SIGN_IN_LOCK_AFTER", "SIGN_IN_ADDRESS_TRIES"];
const saved: Record<string, string | undefined> = {};

beforeAll(async () => {
  L = await import("./signInLimits");
  for (const k of SETTINGS) saved[k] = process.env[k];
});
beforeEach(() => {
  store = L.memorySignInLimitStore();
  L._useSignInLimitStore(store);
  for (const k of SETTINGS) delete process.env[k];
});
afterEach(() => {
  for (const k of SETTINGS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});
afterAll(() => L._useSignInLimitStore(null));

/** One wrong try at `when`; returns whether it was allowed to go ahead. */
async function wrongTry(input: Parameters<Limits["startSignInTry"]>[0], when: Date): Promise<boolean> {
  const t = await L.startSignInTry(input, when);
  await L.noteSignIn(t, "failure", NOTE, when);
  return t.allowed;
}

describe("the numbers", () => {
  test("defaults: 10 free tries, waits up to 60 minutes, a lock after 100, addresses not counted", () => {
    expect(L.signInLimitSettings()).toEqual({ freeTries: 10, maxWaitMinutes: 60, lockAfter: 100, addressTries: 0 });
  });

  test("settings are read, and the lock never comes later than 100 tries", () => {
    process.env.SIGN_IN_FREE_TRIES = "5";
    process.env.SIGN_IN_MAX_WAIT_MINUTES = "15";
    process.env.SIGN_IN_LOCK_AFTER = "500";
    process.env.SIGN_IN_ADDRESS_TRIES = "50";
    expect(L.signInLimitSettings()).toEqual({ freeTries: 5, maxWaitMinutes: 15, lockAfter: 100, addressTries: 50 });
  });

  test("a setting that is not a whole number keeps the default; the lock comes after the free tries", () => {
    process.env.SIGN_IN_FREE_TRIES = "ten";
    process.env.SIGN_IN_MAX_WAIT_MINUTES = "-3";
    process.env.SIGN_IN_LOCK_AFTER = "2";
    const s = L.signInLimitSettings();
    expect(s.freeTries).toBe(10);
    expect(s.maxWaitMinutes).toBe(60);
    expect(s.lockAfter).toBe(11);
  });

  test("waits: none for the free tries, then 30 seconds doubling up to the longest wait, then the lock", () => {
    const s = L.SIGN_IN_LIMIT_DEFAULTS;
    expect(L.waitAfter(9, s)).toBeNull();
    expect(L.waitAfter(10, s)).toBe(30_000);
    expect(L.waitAfter(11, s)).toBe(60_000);
    expect(L.waitAfter(12, s)).toBe(120_000);
    expect(L.waitAfter(20, s)).toBe(60 * 60_000);
    expect(L.waitAfter(99, s)).toBe(60 * 60_000);
    expect(L.waitAfter(100, s)).toBe(Infinity);
    // Emailed codes are never locked for good.
    expect(L.waitAfter(100, s, false)).toBe(60 * 60_000);
  });
});

describe("an account's wrong tries", () => {
  test("the free tries go through, then the account waits, and a try after the wait goes through again", async () => {
    for (let i = 0; i < 10; i++) expect(await wrongTry({ account: ACCOUNT }, at(i))).toBe(true);
    expect(await wrongTry({ account: ACCOUNT }, at(10))).toBe(false);
    expect(await wrongTry({ account: ACCOUNT }, at(38))).toBe(false);
    // 30 seconds after the 10th wrong try.
    expect(await wrongTry({ account: ACCOUNT }, at(40))).toBe(true);
    // The 11th wrong try: a minute this time.
    expect(await wrongTry({ account: ACCOUNT }, at(99))).toBe(false);
    expect(await wrongTry({ account: ACCOUNT }, at(101))).toBe(true);
  });

  test("a refused try is not counted, so waiting tries do not make the wait longer", async () => {
    for (let i = 0; i < 10; i++) await wrongTry({ account: ACCOUNT }, at(0));
    for (let i = 0; i < 50; i++) await wrongTry({ account: ACCOUNT }, at(1));
    expect((await L.signInLimitOf(ACCOUNT, at(1))).failures).toBe(10);
  });

  test("tries sent all at once get only the free tries", async () => {
    const tries = await Promise.all(
      Array.from({ length: 40 }, () => L.startSignInTry({ account: ACCOUNT }, at(0))),
    );
    expect(tries.filter((t) => t.allowed).length).toBe(10);
  });

  test("one account's tries do not hold up another", async () => {
    for (let i = 0; i < 10; i++) await wrongTry({ account: ACCOUNT }, at(0));
    expect(await wrongTry({ account: OTHER }, at(1))).toBe(true);
  });

  test("a finished sign-in clears the count", async () => {
    for (let i = 0; i < 9; i++) await wrongTry({ account: ACCOUNT }, at(0));
    const right = await L.startSignInTry({ account: ACCOUNT }, at(1));
    await L.noteSignIn(right, "success", NOTE, at(1));
    expect((await L.signInLimitOf(ACCOUNT, at(1))).failures).toBe(0);
  });

  test("a right password with a second step to come gives its try back but keeps the count", async () => {
    for (let i = 0; i < 9; i++) await wrongTry({ account: ACCOUNT }, at(0));
    const right = await L.startSignInTry({ account: ACCOUNT }, at(1));
    await L.noteSignIn(right, "next-step", NOTE, at(1));
    expect((await L.signInLimitOf(ACCOUNT, at(1)))).toEqual({ failures: 9, waitUntil: null, locked: false });
    // The 10th wrong try starts the wait, as without the right password.
    expect(await wrongTry({ account: ACCOUNT }, at(2))).toBe(true);
    expect(await wrongTry({ account: ACCOUNT }, at(3))).toBe(false);
  });

  test("a right password while waiting is refused like a wrong one and changes nothing", async () => {
    for (let i = 0; i < 10; i++) await wrongTry({ account: ACCOUNT }, at(0));
    const right = await L.startSignInTry({ account: ACCOUNT }, at(5));
    expect(right.allowed).toBe(false);
    await L.noteSignIn(right, "success", NOTE, at(5));
    expect((await L.signInLimitOf(ACCOUNT, at(5))).failures).toBe(10);
  });

  test("after the last allowed wrong try the account is locked until it is cleared", async () => {
    process.env.SIGN_IN_FREE_TRIES = "2";
    process.env.SIGN_IN_LOCK_AFTER = "4";
    process.env.SIGN_IN_MAX_WAIT_MINUTES = "1";
    let when = 0;
    for (let i = 0; i < 4; i++) {
      expect(await wrongTry({ account: ACCOUNT }, at(when))).toBe(true);
      when += 120;
    }
    // Days later it is still locked.
    expect(await wrongTry({ account: ACCOUNT }, at(when + 10 * 86_400))).toBe(false);
    expect(await L.signInLimitOf(ACCOUNT, at(when))).toEqual({ failures: 4, waitUntil: null, locked: true });
    const view = await L.startSignInTry({ account: ACCOUNT }, at(when));
    expect(L.tooManyTriesMessage(view, "codes")).toContain("Ask an administrator");

    await L.clearSignInLimit(ACCOUNT);
    expect(await L.signInLimitOf(ACCOUNT, at(when))).toEqual({ failures: 0, waitUntil: null, locked: false });
    expect(await wrongTry({ account: ACCOUNT }, at(when + 1))).toBe(true);
  });

  test("the administrator's view says until when tries wait", async () => {
    for (let i = 0; i < 10; i++) await wrongTry({ account: ACCOUNT }, at(0));
    expect(await L.signInLimitOf(ACCOUNT, at(1))).toEqual({
      failures: 10,
      waitUntil: at(30).toISOString(),
      locked: false,
    });
    const waiting = await L.startSignInTry({ account: ACCOUNT }, at(1));
    expect(L.tooManyTriesMessage(waiting, "passwords", at(1))).toBe(
      "Too many wrong passwords. Wait 1 minute, then try again.",
    );
  });
});

describe("emailed codes and client addresses", () => {
  test("emailed codes count per email address however it is typed, and are never locked for good", async () => {
    process.env.SIGN_IN_FREE_TRIES = "2";
    process.env.SIGN_IN_LOCK_AFTER = "3";
    const code = (email: string) => ({ emailedCode: { kind: "reset-code" as const, email } });
    let when = 0;
    for (let i = 0; i < 6; i++) {
      expect(await wrongTry(code(i % 2 ? " Salma@Example.test " : "salma@example.test"), at(when))).toBe(true);
      when += 3700;
    }
    expect(await wrongTry(code("other@example.test"), at(when))).toBe(true);
    // No email address is stored in plain text.
    expect([...store.rows.keys()].join(" ")).not.toContain("example");
  });

  test("addresses are not counted unless the setting is on", async () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.9" });
    expect(L.signInAddress(headers)).toBeNull();
    process.env.SIGN_IN_ADDRESS_TRIES = "3";
    expect(L.signInAddress(headers)).toBe("203.0.113.9");
  });

  test("the address is the last X-Forwarded-For entry, the one the server's own proxy wrote", () => {
    process.env.SIGN_IN_ADDRESS_TRIES = "3";
    expect(L.signInAddress(new Headers({ "x-forwarded-for": "1.2.3.4, 198.51.100.7" }))).toBe("198.51.100.7");
    expect(L.signInAddress({ "x-forwarded-for": "1.2.3.4,198.51.100.7" })).toBe("198.51.100.7");
    expect(L.signInAddress(new Headers({ "x-real-ip": "198.51.100.8" }))).toBe("198.51.100.8");
    expect(L.signInAddress(new Headers())).toBeNull();
  });

  test("one address's wrong tries across accounts make it wait until the hour is over", async () => {
    process.env.SIGN_IN_ADDRESS_TRIES = "3";
    const address = "198.51.100.7";
    expect(await wrongTry({ account: ACCOUNT, address }, at(0))).toBe(true);
    expect(await wrongTry({ account: OTHER, address }, at(1))).toBe(true);
    expect(await wrongTry({ address }, at(2))).toBe(true);
    expect(await wrongTry({ account: OTHER, address }, at(3))).toBe(false);
    // Another address and the account alone are not held up.
    expect(await wrongTry({ account: OTHER, address: "198.51.100.8" }, at(4))).toBe(true);
    expect(await wrongTry({ address }, at(3600))).toBe(true);
  });

  test("a right try gives the address its try back", async () => {
    process.env.SIGN_IN_ADDRESS_TRIES = "2";
    const address = "198.51.100.7";
    for (let i = 0; i < 5; i++) {
      const t = await L.startSignInTry({ account: ACCOUNT, address }, at(i));
      expect(t.allowed).toBe(true);
      await L.noteSignIn(t, "success", NOTE, at(i));
    }
  });
});

describe("accepted once", () => {
  test("an authenticator code works once per account, until its step is over", async () => {
    const step = Math.floor(T0.getTime() / 30_000);
    expect(await L.useAuthenticatorStepOnce(ACCOUNT, step, T0)).toBe(true);
    expect(await L.useAuthenticatorStepOnce(ACCOUNT, step, at(20))).toBe(false);
    expect(await L.useAuthenticatorStepOnce(OTHER, step, at(20))).toBe(true);
    expect(await L.useAuthenticatorStepOnce(ACCOUNT, step + 1, at(20))).toBe(true);
  });

  test("a second-step proof works once", async () => {
    const proof = { userId: ACCOUNT, email: "rana@example.test", authMethod: "totp" as const, issuedAt: T0.getTime() / 1000 };
    expect(await L.useSecondStepProofOnce("proof-a", proof, T0)).toBe(true);
    expect(await L.useSecondStepProofOnce("proof-a", proof, at(10))).toBe(false);
    expect(await L.useSecondStepProofOnce("proof-b", proof, at(10))).toBe(true);
  });

  test("marks used at the same moment: exactly one wins", async () => {
    const step = Math.floor(T0.getTime() / 30_000);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => L.useAuthenticatorStepOnce(ACCOUNT, step, T0)),
    );
    expect(results.filter(Boolean).length).toBe(1);
  });
});
