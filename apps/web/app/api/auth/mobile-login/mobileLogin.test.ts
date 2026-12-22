// Phone sign-in (/api/auth/mobile-login and its verify-2fa step) and web
// sign-in (NextAuth credentials) with a stand-in database: accounts with an
// authenticator get a second step whatever the settings say, accounts without
// one sign in as before.
import { beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { getTableName } from "drizzle-orm";
import { TOTP } from "otpauth";
import { type StoredAccountType, CLINICIAN } from "@firstline/shared/user";

const SECRET = "test-jwt-secret-for-phone-sign-in-0123456789";
process.env.JWT_SECRET = SECRET;
process.env.TOTP_ENCRYPTION_KEY = "a".repeat(64);
process.env.REQUIRE_2FA_LOGIN = "true";
process.env.SKIP_2FA_IN_DEV = "false";

interface FakeUser {
  id: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  accountType: StoredAccountType;
  authorized: boolean;
  admin: { id: string } | null;
  settings: null;
  doctorSpecialty: string[];
  countries: string[];
  languages: string[];
  twoFactorStatus: string | null;
  twoFactorGraceDeadline: Date | null;
  tokenVersion: number;
}

const state: {
  users: FakeUser[];
  totp: Record<string, { id: string; encryptedSecret: string; encryptionIv: string; encryptionTag: string }>;
} = { users: [], totp: {} };

// Drizzle `where` objects are opaque here; the routes look users up by email or id
// and the stand-in finds the one row whose value appears in the condition.
function rowMatching<T extends { id: string; email?: string }>(rows: T[], where: unknown): T | undefined {
  const seen = new WeakSet<object>();
  const values: unknown[] = [];
  const walk = (v: unknown, depth: number) => {
    if (depth > 8 || v === null || v === undefined) return;
    if (typeof v === "string") values.push(v);
    else if (typeof v === "object") {
      if (seen.has(v as object)) return;
      seen.add(v as object);
      if ("value" in (v as Record<string, unknown>)) values.push((v as { value: unknown }).value);
      for (const k of Object.keys(v as object)) walk((v as Record<string, unknown>)[k], depth + 1);
    }
  };
  walk(where, 0);
  return rows.find((r) => values.includes(r.id) || (r.email && values.includes(r.email)));
}

const fakeDb = {
  query: {
    users: {
      findFirst: async (args: { where: unknown }) => rowMatching(state.users, args.where),
    },
    totpCredentials: {
      findFirst: async (args: { where: unknown }) => {
        const u = rowMatching(state.users, args.where);
        return u ? state.totp[u.id] : undefined;
      },
    },
  },
  select: () => ({
    from: (table: unknown) => ({
      where: async (where: unknown) => {
        const u = rowMatching(state.users, where);
        const name = getTableName(table as never);
        const n = name === "totp_credentials" && u && state.totp[u.id] ? 1 : 0;
        return [{ count: n }];
      },
    }),
  }),
  update: () => ({ set: () => ({ where: async () => [] }) }),
};

mock.module("@/db/connection", () => ({ db: fakeDb }));
mock.module("@/lib/confirmations/signIn", () => ({
  telegramSignInAvailable: async () => false,
}));

let login: (req: Request) => Promise<Response>;
let webStep: (email: string) => Promise<{ kind: string; methods?: string[] }>;
let verify2fa: (req: Request) => Promise<Response>;
let totpSecret = "";
let resetAttempts: () => void;

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  const loginRoute = await import("./route");
  const verifyRoute = await import("./verify-2fa/route");
  login = (req) => loginRoute.POST(new NextRequest(req));
  verify2fa = (req) => verifyRoute.POST(new NextRequest(req));
  resetAttempts = (await import("@/lib/totpAttempts"))._resetTotpFailures;
  // Web sign-in (lib/auth.ts authorize) makes the same call after the password.
  const { passwordSignInSecondStep } = await import("@/lib/signInSecondStep");
  webStep = (email) => {
    const u = state.users.find((x) => x.email === email)!;
    return passwordSignInSecondStep(u, { secret: SECRET, gracePeriodDays: 14 });
  };

  const { generateTotpSecret } = await import("@/lib/totp");
  const generated = generateTotpSecret("amal@example.test");
  totpSecret = generated.secret;
  const hash = await bcrypt.hash("made-up-password", 4);
  const common = {
    password: hash,
    accountType: CLINICIAN as const,
    authorized: true,
    settings: null,
    doctorSpecialty: [],
    countries: [],
    languages: [],
    twoFactorStatus: null,
    twoFactorGraceDeadline: null,
    tokenVersion: 0,
  };
  state.users = [
    { ...common, id: "11111111-1111-4111-8111-111111111111", email: "basim@example.test", firstName: "Basim", lastName: "Test", admin: null },
    { ...common, id: "22222222-2222-4222-8222-222222222222", email: "amal@example.test", firstName: "Amal", lastName: "Test", admin: { id: "adm-1" }, twoFactorStatus: "active" },
  ];
  state.totp = {
    "22222222-2222-4222-8222-222222222222": {
      id: "totp-1",
      encryptedSecret: generated.encrypted.encrypted,
      encryptionIv: generated.encrypted.iv,
      encryptionTag: generated.encrypted.tag,
    },
  };
});

beforeEach(() => resetAttempts());

const post = (path: string, body: unknown) =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

function currentCode(): string {
  return new TOTP({ secret: totpSecret, digits: 6, period: 30, algorithm: "SHA1" }).generate();
}
function wrongCode(): string {
  const right = currentCode();
  // Differs from the codes of the neighbouring time steps too.
  return right === "000000" ? "111111" : "000000";
}

describe("phone sign-in without an authenticator", () => {
  test("password alone returns a session token, as before", async () => {
    const res = await login(post("/api/auth/mobile-login", { email: "basim@example.test", password: "made-up-password" }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.requires2FA).toBeUndefined();
    expect(typeof body.authToken).toBe("string");
    expect(body.token).toBe(body.authToken);
    const claims = jwt.decode(body.authToken) as Record<string, unknown>;
    expect(claims.purpose).toBe("api_session");
    expect(claims.tv).toBe(0);
  });

  test("a wrong password is refused", async () => {
    const res = await login(post("/api/auth/mobile-login", { email: "basim@example.test", password: "nope" }));
    expect(res.status).toBe(401);
  });
});

describe("phone sign-in with an authenticator", () => {
  async function challenge() {
    const res = await login(post("/api/auth/mobile-login", { email: "amal@example.test", password: "made-up-password" }));
    return { res, body: await res.json() };
  }

  test("the password step returns a challenge and no session token", async () => {
    const { body } = await challenge();
    expect(body.success).toBe(false);
    expect(body.requires2FA).toBe(true);
    expect(body.methods).toEqual(["totp"]);
    expect(typeof body.loginToken).toBe("string");
    expect(body.authToken).toBeUndefined();
    expect(body.token).toBeUndefined();
    const claims = jwt.decode(body.loginToken) as Record<string, unknown>;
    expect(claims.purpose).toBe("2fa_login");
    expect(claims.id).toBeUndefined();
  });

  test("the right code finishes sign-in with a session token", async () => {
    const { body } = await challenge();
    const res = await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken: body.loginToken, totpCode: currentCode() }));
    const done = await res.json();
    expect(res.status).toBe(200);
    expect(done.success).toBe(true);
    expect(typeof done.authToken).toBe("string");
    expect(done.user.isAdmin).toBe(true);
  });

  test("a wrong code is refused", async () => {
    const { body } = await challenge();
    const res = await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken: body.loginToken, totpCode: wrongCode() }));
    const done = await res.json();
    expect(res.status).toBe(400);
    expect(done.success).toBe(false);
    expect(done.authToken).toBeUndefined();
  });

  test("after 5 wrong codes even the right code waits", async () => {
    const { body } = await challenge();
    for (let i = 0; i < 5; i++) {
      const r = await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken: body.loginToken, totpCode: wrongCode() }));
      expect(r.status).toBe(400);
    }
    const res = await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken: body.loginToken, totpCode: currentCode() }));
    const done = await res.json();
    expect(res.status).toBe(429);
    expect(done.error).toContain("Too many wrong codes");
    expect(done.authToken).toBeUndefined();
  });

  test("the challenge itself is not accepted as the second step", async () => {
    const { body } = await challenge();
    const viaVerify = await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken: body.loginToken, passkeyToken: body.loginToken }));
    expect(viaVerify.status).toBe(401);
    expect((await viaVerify.json()).authToken).toBeUndefined();

    const viaLogin = await login(post("/api/auth/mobile-login", { email: "amal@example.test", passkeyToken: body.loginToken }));
    expect(viaLogin.status).toBe(401);
    expect((await viaLogin.json()).authToken).toBeUndefined();
  });

  test("a finished passkey step still signs in", async () => {
    const { body } = await challenge();
    const passkeyToken = jwt.sign(
      { userId: "22222222-2222-4222-8222-222222222222", email: "amal@example.test", credentialId: "c-1", authMethod: "passkey" },
      SECRET,
      { expiresIn: "5m" },
    );
    const res = await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken: body.loginToken, passkeyToken }));
    expect(res.status).toBe(200);
    expect(typeof (await res.json()).authToken).toBe("string");
  });
});

// Settings that would otherwise let a password alone through.
function withSettings(env: Record<string, string | undefined>, run: () => Promise<void>) {
  return async () => {
    const saved: Record<string, string | undefined> = {};
    for (const k of Object.keys(env)) {
      saved[k] = process.env[k];
      if (env[k] === undefined) delete process.env[k];
      else process.env[k] = env[k];
    }
    try {
      await run();
    } finally {
      for (const k of Object.keys(saved)) {
        if (saved[k] === undefined) delete process.env[k];
        else process.env[k] = saved[k];
      }
    }
  };
}

const SKIPPING_SETTINGS = [
  { name: "REQUIRE_2FA_LOGIN off", env: { REQUIRE_2FA_LOGIN: "false" } },
  { name: "REQUIRE_2FA_LOGIN unset", env: { REQUIRE_2FA_LOGIN: undefined } },
  { name: "SKIP_2FA_IN_DEV on", env: { REQUIRE_2FA_LOGIN: "true", SKIP_2FA_IN_DEV: "true" } },
];

describe("an account with an authenticator is always asked", () => {
  for (const s of SKIPPING_SETTINGS) {
    test(
      `phone, ${s.name}`,
      withSettings(s.env, async () => {
        const res = await login(post("/api/auth/mobile-login", { email: "amal@example.test", password: "made-up-password" }));
        const body = await res.json();
        expect(body.requires2FA).toBe(true);
        expect(body.methods).toEqual(["totp"]);
        expect(body.authToken).toBeUndefined();
        expect(body.token).toBeUndefined();
      }),
    );

    test(
      `web, ${s.name}`,
      withSettings(s.env, async () => {
        const step = await webStep("amal@example.test");
        expect(step.kind).toBe("ask");
        expect(step.methods).toEqual(["totp"]);
      }),
    );
  }

  test(
    "an account without one still signs in with the password when the setting is off",
    withSettings({ REQUIRE_2FA_LOGIN: "false" }, async () => {
      const res = await login(post("/api/auth/mobile-login", { email: "basim@example.test", password: "made-up-password" }));
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(typeof body.authToken).toBe("string");

      expect((await webStep("basim@example.test")).kind).toBe("none");
    }),
  );

});
