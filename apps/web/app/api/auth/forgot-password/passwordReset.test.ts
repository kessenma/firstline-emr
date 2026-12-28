// Forgot-password by emailed code (verify-code, then reset-password) with a
// stand-in database: the new password is accepted only after the code was
// entered, wrong codes are limited, and the code works once.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";

process.env.JWT_SECRET = "test-jwt-secret-for-password-reset-01234567";

const EMAIL = "salma@example.test";
const state: {
  user: { id: string; email: string; tempPasswordResetCode: string | null; tempCodeExpiry: Date | null } | null;
  resets: number;
  updateError: Error | null;
} = { user: null, resets: 0, updateError: null };

// lib/auth-db-helpers.ts reads the account with select().from().where().limit()
// and stores the new password with update().set().where().returning().
const fakeDb = {
  select: () => ({
    from: () => ({
      where: () => ({
        limit: async () => (state.user ? [{ ...state.user }] : []),
      }),
    }),
  }),
  update: () => ({
    set: (values: Record<string, unknown>) => ({
      where: () => ({
        returning: async () => {
          if (state.updateError) throw state.updateError;
          if (!state.user) return [];
          state.resets += 1;
          state.user.tempPasswordResetCode = (values.tempPasswordResetCode as string | null) ?? null;
          state.user.tempCodeExpiry = (values.tempCodeExpiry as Date | null) ?? null;
          return [{ id: state.user.id }];
        },
      }),
    }),
  }),
};
mock.module("@/db", () => ({ pool: {}, db: fakeDb }));
mock.module("@/db/connection", () => ({ pool: {}, db: fakeDb }));

let verify: (body: unknown) => Promise<Response>;
let reset: (body: unknown) => Promise<Response>;
let linkReset: (body: unknown) => Promise<Response>;
let requestCode: (body: unknown, ip: string) => Promise<Response>;
let clear: () => void;
let freeTries = 0;

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  const v = await import("./verify-code/route");
  const r = await import("./reset-password/route");
  const l = await import("./admin-pw-reset/route");
  const s = await import("./send-verification-code/route");
  const req = (path: string, body: unknown, ip = "192.0.2.1") =>
    new NextRequest(
      new Request(`http://localhost/api/auth/forgot-password/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": ip },
        body: JSON.stringify(body),
      }),
    );
  requestCode = (body, ip) => s.POST(req("send-verification-code", body, ip));
  verify = (body) => v.POST(req("verify-code", body));
  reset = (body) => r.POST(req("reset-password", body));
  linkReset = (body) => l.POST(req("admin-pw-reset", body));
  const resetProof = (await import("@/lib/passwordResetProof"))._resetPasswordResetState;
  // A reset ends the account's staff sessions (lib/sessions/): kept in memory here.
  (await import("@/lib/testing/sessionTokens")).testSessionStore();
  // Wrong codes are counted in memory here (lib/signInLimits.ts).
  const signInLimits = await import("@/lib/signInLimits");
  const limits = signInLimits.memorySignInLimitStore();
  signInLimits._useSignInLimitStore(limits);
  freeTries = signInLimits.SIGN_IN_LIMIT_DEFAULTS.freeTries;
  clear = () => {
    resetProof();
    limits.rows.clear();
  };
});

afterAll(async () => {
  (await import("@/lib/signInLimits"))._useSignInLimitStore(null);
  (await import("@/lib/testing/sessionTokens")).stopTestSessions();
});

beforeEach(() => {
  clear();
  state.resets = 0;
  state.updateError = null;
  state.user = {
    id: "eeeeeeee-5555-4555-8555-555555555555",
    email: EMAIL,
    tempPasswordResetCode: "A1B2C3",
    tempCodeExpiry: new Date(Date.now() + 30 * 60 * 1000),
  };
});

describe("password reset by emailed code", () => {
  test("a new password without the code is refused", async () => {
    const res = await reset({ email: EMAIL, newPassword: "made-up-password-2" });
    expect(res.status).toBe(400);
    expect(state.resets).toBe(0);
  });

  test("a reset token from the code step lets the reset through, once", async () => {
    const v = await verify({ email: EMAIL, tempCode: "A1B2C3" });
    const body = await v.json();
    expect(v.status).toBe(200);
    expect(typeof body.resetToken).toBe("string");

    const res = await reset({ email: EMAIL, newPassword: "made-up-password-2", resetToken: body.resetToken });
    expect(res.status).toBe(200);
    expect(state.resets).toBe(1);

    // The code is used up: the same token doesn't work again.
    state.user!.tempPasswordResetCode = "D4E5F6";
    const again = await reset({ email: EMAIL, newPassword: "made-up-password-3", resetToken: body.resetToken });
    expect(again.status).toBe(400);
    expect(state.resets).toBe(1);
  });

  test("a reset token for another account is refused", async () => {
    const v = await verify({ email: EMAIL, tempCode: "A1B2C3" });
    const { resetToken } = await v.json();
    state.user!.email = "other@example.test";
    const res = await reset({ email: "other@example.test", newPassword: "made-up-password-2", resetToken });
    expect(res.status).toBe(400);
  });

  test("the code itself works in place of the token", async () => {
    expect((await reset({ email: EMAIL, newPassword: "made-up-password-2", tempCode: "A1B2C3" })).status).toBe(200);
  });

  test("older phone builds: a code entered on this server lets the reset through", async () => {
    expect((await verify({ email: EMAIL, tempCode: "A1B2C3" })).status).toBe(200);
    const res = await reset({ email: EMAIL, newPassword: "made-up-password-2" });
    expect(res.status).toBe(200);
  });

  test("after the free wrong codes even the right code waits", async () => {
    for (let i = 0; i < freeTries; i++) {
      expect((await verify({ email: EMAIL, tempCode: "000000" })).status).toBe(401);
    }
    expect((await verify({ email: EMAIL, tempCode: "A1B2C3" })).status).toBe(429);
    expect((await reset({ email: EMAIL, newPassword: "made-up-password-2", tempCode: "A1B2C3" })).status).toBe(429);
    expect(state.resets).toBe(0);
  });

  test.each([
    ["too short", "plum-7", "at least 8 characters"],
    ["without a number", "made-up-password", "at least one number"],
  ])("a new password %s is refused with the rule, and the code still works", async (_why, pw, words) => {
    const res = await reset({ email: EMAIL, newPassword: pw, tempCode: "A1B2C3" });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toContain(words);
    expect(state.resets).toBe(0);

    expect((await reset({ email: EMAIL, newPassword: "made-up-password-2", tempCode: "A1B2C3" })).status).toBe(200);
    expect(state.resets).toBe(1);
  });

  test("a new password that isn't text is refused", async () => {
    const res = await reset({ email: EMAIL, newPassword: 123456789, tempCode: "A1B2C3" });
    expect(res.status).toBe(400);
    expect(state.resets).toBe(0);
  });
});

/** Status and body of an answer, to compare two answers whole. */
const answer = async (res: Response) => ({ status: res.status, body: await res.json() });

describe("the emailed-code steps answer alike for every address", () => {
  const unknown = "nobody-here@example.test";
  const noAccount = () => {
    state.user = null;
  };

  test("reset step: an unknown address gets the answer of a wrong code", async () => {
    const wrong = await answer(await reset({ email: EMAIL, newPassword: "made-up-password-2", tempCode: "000000" }));
    clear();
    noAccount();
    const none = await answer(await reset({ email: unknown, newPassword: "made-up-password-2", tempCode: "000000" }));
    expect(wrong.status).toBe(400);
    expect(none).toEqual(wrong);
    expect(JSON.stringify(none)).not.toContain("not found");
  });

  test("reset step: no code at all, an expired code, no code sent: the same answer", async () => {
    const wrong = await answer(await reset({ email: EMAIL, newPassword: "made-up-password-2", tempCode: "000000" }));
    clear();
    const noProof = await answer(await reset({ email: EMAIL, newPassword: "made-up-password-2" }));
    state.user!.tempCodeExpiry = new Date(Date.now() - 1000);
    const expired = await answer(await reset({ email: EMAIL, newPassword: "made-up-password-2", tempCode: "A1B2C3" }));
    state.user!.tempPasswordResetCode = null;
    state.user!.tempCodeExpiry = null;
    const neverSent = await answer(await reset({ email: EMAIL, newPassword: "made-up-password-2", tempCode: "A1B2C3" }));
    expect([noProof, expired, neverSent]).toEqual([wrong, wrong, wrong]);
    expect(state.resets).toBe(0);
  });

  test("reset step: a code guessed for an unknown address counts toward the limit too", async () => {
    noAccount();
    for (let i = 0; i < freeTries; i++) {
      expect((await reset({ email: unknown, newPassword: "made-up-password-2", tempCode: "000000" })).status).toBe(400);
    }
    expect((await reset({ email: unknown, newPassword: "made-up-password-2", tempCode: "000000" })).status).toBe(429);
  });

  test("code step: unknown address, wrong code and expired code get one answer", async () => {
    const wrong = await answer(await verify({ email: EMAIL, tempCode: "000000" }));
    state.user!.tempCodeExpiry = new Date(Date.now() - 1000);
    const expired = await answer(await verify({ email: EMAIL, tempCode: "A1B2C3" }));
    noAccount();
    const none = await answer(await verify({ email: unknown, tempCode: "000000" }));
    expect(wrong.status).toBe(401);
    expect([expired, none]).toEqual([wrong, wrong]);
  });

  test("code step: an unknown address reaches the wrong-code limit like a real one", async () => {
    noAccount();
    for (let i = 0; i < freeTries; i++) {
      expect((await verify({ email: unknown, tempCode: "000000" })).status).toBe(401);
    }
    expect((await verify({ email: unknown, tempCode: "000000" })).status).toBe(429);
  });
});

describe("asking for a code", () => {
  const realFetch = globalThis.fetch;
  const savedKey = process.env.RESEND_API_KEY;
  let mailCalls = 0;
  let releaseMail: () => void = () => {};

  beforeEach(() => {
    mailCalls = 0;
    process.env.RESEND_API_KEY = "re_made_up_key";
    // The mail service never answers until released: the answer must not wait for it.
    globalThis.fetch = ((..._args: unknown[]) => {
      mailCalls += 1;
      return new Promise<Response>((_resolve, reject) => {
        releaseMail = () => reject(new Error("mail service unavailable"));
      });
    }) as typeof fetch;
  });
  afterAll(() => {
    globalThis.fetch = realFetch;
    if (savedKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = savedKey;
  });

  test("an address with an account and one without get the same answer", async () => {
    const known = await answer(await requestCode({ email: EMAIL }, "192.0.2.10"));
    state.user = null;
    const none = await answer(await requestCode({ email: "nobody-here@example.test" }, "192.0.2.11"));
    expect(known.status).toBe(200);
    expect(none).toEqual(known);
  });

  test("the answer doesn't wait for the email, and a failed email doesn't change it", async () => {
    const first = await answer(await requestCode({ email: EMAIL }, "192.0.2.12"));
    await new Promise((r) => setTimeout(r, 20));
    expect(mailCalls).toBe(1);
    releaseMail();
    await new Promise((r) => setTimeout(r, 20));
    expect(first).toEqual({
      status: 200,
      body: { message: "If the email exists, a verification code has been sent." },
    });
  });
});

describe("password reset by the admin's link", () => {
  test("a failure answers 500 without the error's text", async () => {
    state.updateError = new Error("Failed query: update users set password = made-up-hash-value");
    const logged: unknown[][] = [];
    const realError = console.error;
    console.error = (...args: unknown[]) => {
      logged.push(args);
    };
    try {
      const res = await linkReset({ code: "link-code-1", newPassword: "made-up-password-2" });
      expect(res.status).toBe(500);
      const text = JSON.stringify(await res.json());
      expect(text).not.toContain("made-up-hash-value");
      expect(text).not.toContain("Failed query");
    } finally {
      console.error = realError;
    }
    expect(logged.length).toBe(1);
    expect(JSON.stringify(logged)).not.toContain("made-up-hash-value");
  });

  test.each([
    ["too short", "plum-7", "at least 8 characters"],
    ["without a number", "made-up-password", "at least one number"],
  ])("a new password %s is refused with the rule, and the link still works", async (_why, pw, words) => {
    const res = await linkReset({ code: "link-code-1", newPassword: pw });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toContain(words);
    expect(state.resets).toBe(0);

    expect((await linkReset({ code: "link-code-1", newPassword: "made-up-password-2" })).status).toBe(200);
    expect(state.resets).toBe(1);
  });

  test("a new password that isn't text is refused", async () => {
    const res = await linkReset({ code: "link-code-1", newPassword: ["made-up-password-2"] });
    expect(res.status).toBe(400);
    expect(state.resets).toBe(0);
  });
});
