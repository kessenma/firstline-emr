// Forgot-password by emailed code (verify-code, then reset-password) with a
// stand-in database: the new password is accepted only after the code was
// entered, wrong codes are limited, and the code works once.
import { beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";

process.env.JWT_SECRET = "test-jwt-secret-for-password-reset-01234567";

const EMAIL = "salma@example.test";
const state: {
  user: { id: string; email: string; tempPasswordResetCode: string | null; tempCodeExpiry: Date | null } | null;
  resets: number;
} = { user: null, resets: 0 };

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
mock.module("@/db", () => ({ db: fakeDb }));
mock.module("@/db/connection", () => ({ db: fakeDb }));

let verify: (body: unknown) => Promise<Response>;
let reset: (body: unknown) => Promise<Response>;
let linkReset: (body: unknown) => Promise<Response>;
let clear: () => void;

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  const v = await import("./verify-code/route");
  const r = await import("./reset-password/route");
  const l = await import("./admin-pw-reset/route");
  const req = (path: string, body: unknown) =>
    new NextRequest(
      new Request(`http://localhost/api/auth/forgot-password/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  verify = (body) => v.POST(req("verify-code", body));
  reset = (body) => r.POST(req("reset-password", body));
  linkReset = (body) => l.POST(req("admin-pw-reset", body));
  clear = (await import("@/lib/passwordResetProof"))._resetPasswordResetState;
});

beforeEach(() => {
  clear();
  state.resets = 0;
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

  test("after 5 wrong codes even the right code waits", async () => {
    for (let i = 0; i < 5; i++) {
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

describe("password reset by the admin's link", () => {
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
