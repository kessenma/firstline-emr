// Phone sign-in (/api/auth/mobile-login and its verify-2fa step) and web
// sign-in (NextAuth credentials) with a stand-in database: accounts with an
// authenticator get a second step whatever the settings say, accounts without
// one sign in as before.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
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
  password: string | null;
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

// Every name db/connection exports: lib/auth.ts (loaded below) reaches modules that import them.
mock.module("@/db/connection", () => ({
  db: fakeDb,
  pool: {},
  getPool: () => ({}),
  testConnection: async () => true,
}));
mock.module("@/lib/confirmations/signIn", () => ({
  telegramSignInAvailable: async () => false,
}));

let login: (req: Request) => Promise<Response>;
let webStep: (email: string) => Promise<{ kind: string; methods?: string[] }>;
let verify2fa: (req: Request) => Promise<Response>;
let totpSecret = "";
let limits: ReturnType<typeof import("@/lib/signInLimits").memorySignInLimitStore>;
const resetAttempts = () => limits.rows.clear();
let freeTries = 0;
// Every sign-in writes a staff session row and fails without one (lib/sessions/): rows are
// kept in memory here.
let sessions: ReturnType<typeof import("@/lib/sessions").memoryStaffSessionStore>;

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  const staffSessions = await import("@/lib/sessions");
  sessions = staffSessions.memoryStaffSessionStore();
  staffSessions._useStaffSessionStore(sessions);
  const loginRoute = await import("./route");
  const verifyRoute = await import("./verify-2fa/route");
  login = (req) => loginRoute.POST(new NextRequest(req));
  verify2fa = (req) => verifyRoute.POST(new NextRequest(req));
  // Tries and used codes are counted in memory here (lib/signInLimits.ts).
  const signInLimits = await import("@/lib/signInLimits");
  limits = signInLimits.memorySignInLimitStore();
  freeTries = signInLimits.SIGN_IN_LIMIT_DEFAULTS.freeTries;
  signInLimits._useSignInLimitStore(limits);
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
    // Waiting for approval, and an account without a password (sign-in answers below).
    { ...common, id: "33333333-3333-4333-8333-333333333333", email: "cyrus@example.test", firstName: "Cyrus", lastName: "Test", admin: null, authorized: false },
    { ...common, id: "44444444-4444-4444-8444-444444444444", email: "dalia@example.test", firstName: "Dalia", lastName: "Test", admin: null, password: null },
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

// These tests were written while the code's own data shape number was 1, and show the check
// with a server at 1 and at 2. The cutover raised the code's number to 2, so every test here
// starts with a server at 1 stood in; the tests of a server at 2 stand that in themselves.
beforeEach(async () => (await import("@/lib/dataShape")).forceServerDataShapeForTests(1));
afterEach(async () => (await import("@/lib/dataShape")).forceServerDataShapeForTests(null));

beforeEach(() => resetAttempts());
afterAll(async () => {
  (await import("@/lib/signInLimits"))._useSignInLimitStore(null);
  (await import("@/lib/sessions"))._useStaffSessionStore(null);
});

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

  test("after the free wrong codes even the right code waits", async () => {
    const { body } = await challenge();
    for (let i = 0; i < freeTries; i++) {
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

// One limit on tries (lib/signInLimits.ts) and single-use codes and proofs.
describe("limits on tries at phone sign-in", () => {
  const BASIM = { email: "basim@example.test", password: "made-up-password" };
  const signIn = async (body: unknown) => {
    const res = await login(post("/api/auth/mobile-login", body));
    return { status: res.status, body: await res.json() };
  };

  test("after the free wrong passwords the account answers exactly like a wrong password, even to the right one", async () => {
    const wrong = await signIn({ ...BASIM, password: "not-it" });
    expect(wrong).toEqual({ status: 401, body: { success: false, error: "Invalid email or password" } });
    for (let i = 1; i < freeTries + 2; i++) expect(await signIn({ ...BASIM, password: "not-it" })).toEqual(wrong);
    // Waiting: the right password gets the same answer, and so does an address with no account.
    expect(await signIn(BASIM)).toEqual(wrong);
    expect(await signIn({ email: "nobody@example.test", password: "not-it" })).toEqual(wrong);
    // An administrator clears it: the right password signs in again.
    const { clearSignInLimit } = await import("@/lib/signInLimits");
    await clearSignInLimit("11111111-1111-4111-8111-111111111111");
    expect((await signIn(BASIM)).status).toBe(200);
  });

  test("a right password clears the count", async () => {
    for (let i = 0; i < freeTries - 1; i++) await signIn({ ...BASIM, password: "not-it" });
    expect((await signIn(BASIM)).status).toBe(200);
    for (let i = 0; i < freeTries - 1; i++) await signIn({ ...BASIM, password: "not-it" });
    expect((await signIn(BASIM)).status).toBe(200);
  });

  test("an authenticator code that worked once does not work again", async () => {
    const code = currentCode();
    const first = await (await login(post("/api/auth/mobile-login", { email: "amal@example.test", password: "made-up-password" }))).json();
    expect((await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken: first.loginToken, totpCode: code }))).status).toBe(200);
    const again = await (await login(post("/api/auth/mobile-login", { email: "amal@example.test", password: "made-up-password" }))).json();
    const res = await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken: again.loginToken, totpCode: code }));
    expect(res.status).toBe(400);
    expect((await res.json()).authToken).toBeUndefined();
  });

  test("a second-step proof that finished one sign-in does not finish another", async () => {
    const proof = jwt.sign(
      { userId: "22222222-2222-4222-8222-222222222222", email: "amal@example.test", credentialId: "c-1", authMethod: "passkey" },
      SECRET,
      { expiresIn: "5m", jwtid: crypto.randomUUID() },
    );
    expect((await login(post("/api/auth/mobile-login", { email: "amal@example.test", passkeyToken: proof }))).status).toBe(200);
    const again = await login(post("/api/auth/mobile-login", { email: "amal@example.test", passkeyToken: proof }));
    expect(again.status).toBe(401);
    expect(await again.json()).toEqual({ success: false, error: "Invalid passkey authentication" });
    const { loginToken } = await (await login(post("/api/auth/mobile-login", { email: "amal@example.test", password: "made-up-password" }))).json();
    expect((await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken, passkeyToken: proof }))).status).toBe(401);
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

// The data shape number (lib/dataShape.ts): an app states its number in the sign-in body; the
// builds from before the number state none. The server's number is 1, so nobody is refused;
// the refusals are tried with a stand-in of 2.
describe("the data shape number at phone sign-in", () => {
  const TOO_OLD = { error: "This app is too old for this server. Update the app.", code: "APP_TOO_OLD" };
  const BASIM = { email: "basim@example.test", password: "made-up-password" };
  const AMAL = { email: "amal@example.test", password: "made-up-password" };
  let force: (shape: number | null) => void;
  let junk: unknown[];

  beforeAll(async () => {
    force = (await import("@/lib/dataShape")).forceServerDataShapeForTests;
    junk = (await import("@/lib/testing/dataShapeValues")).NOT_A_DATA_SHAPE;
  });
  afterEach(() => force(null));

  const numberIn = (token: string) => (jwt.decode(token) as { ds?: unknown }).ds;
  // A new proof each time, as the passkey step makes one (each is accepted once).
  const passkeyProof = () =>
    jwt.sign(
      { userId: "22222222-2222-4222-8222-222222222222", email: "amal@example.test", credentialId: "c-1", authMethod: "passkey" },
      SECRET,
      { expiresIn: "5m", jwtid: crypto.randomUUID() },
    );
  /** Every body the number can arrive in: left out, a number, or something that is none. */
  const stated = (values: unknown[]) => [{}, ...values.map((dataShape) => ({ dataShape }))];

  test("server at 1, password sign-in: no number, 1, 2 and what is not a number all sign in as before", async () => {
    for (const extra of stated([1, 2, ...junk])) {
      const res = await login(post("/api/auth/mobile-login", { ...BASIM, ...extra }));
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(body.success).toBe(true);
      expect(Object.keys(body)).toEqual(["success", "authToken", "powerSyncToken", "token", "user"]);
      expect(numberIn(body.authToken)).toBe(1);
    }
  });

  test("server at 1, the other answers are the ones they were: a wrong password, a missing field, a second step", async () => {
    for (const extra of stated([1, ...junk])) {
      const wrong = await login(post("/api/auth/mobile-login", { ...BASIM, password: "not-it", ...extra }));
      expect(wrong.status).toBe(401);
      expect(await wrong.json()).toEqual({ success: false, error: "Invalid email or password" });
      const missing = await login(post("/api/auth/mobile-login", { email: BASIM.email, ...extra }));
      expect(missing.status).toBe(400);
      const asked = await login(post("/api/auth/mobile-login", { ...AMAL, ...extra }));
      expect(asked.status).toBe(200);
      expect(Object.keys(await asked.json())).toEqual(["success", "requires2FA", "loginToken", "methods"]);
    }
  });

  test("server at 1, the second step and the passkey sign-in: the same", async () => {
    for (const extra of stated([1, 2, ...junk])) {
      resetAttempts(); // each round uses the same code and proof again
      const { loginToken } = await (await login(post("/api/auth/mobile-login", AMAL))).json();
      const code = await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken, totpCode: currentCode(), ...extra }));
      expect(code.status).toBe(200);
      expect(numberIn((await code.json()).authToken)).toBe(1);

      const proof = await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken, passkeyToken: passkeyProof(), ...extra }));
      expect(proof.status).toBe(200);

      const passkey = await login(post("/api/auth/mobile-login", { email: AMAL.email, passkeyToken: passkeyProof(), ...extra }));
      expect(passkey.status).toBe(200);
      expect(numberIn((await passkey.json()).authToken)).toBe(1);
    }
  });

  test("server at 2, password and passkey sign-in: no number, 1 and what is not a number get 426 and the sentence, and no token", async () => {
    force(2);
    for (const extra of stated([1, ...junk])) {
      for (const body of [
        { ...BASIM, ...extra },
        { ...AMAL, ...extra },
        { email: AMAL.email, passkeyToken: passkeyProof(), ...extra },
        // Told before anything is checked: a wrong password, nobody's address, nothing at all.
        { ...BASIM, password: "not-it", ...extra },
        { email: "nobody@example.test", password: "x", ...extra },
        { ...extra },
      ]) {
        const res = await login(post("/api/auth/mobile-login", body));
        expect(res.status).toBe(426);
        expect(await res.json()).toEqual(TOO_OLD);
      }
    }
  });

  test("server at 2, the second step: the same, with a right code and with a finished passkey step", async () => {
    // The first step, taken while the server was still at 1.
    const { loginToken } = await (await login(post("/api/auth/mobile-login", AMAL))).json();
    force(2);
    for (const extra of stated([1, ...junk])) {
      for (const proof of [{ totpCode: currentCode() }, { passkeyToken: passkeyProof() }, { totpCode: wrongCode() }]) {
        const res = await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken, ...proof, ...extra }));
        expect(res.status).toBe(426);
        expect(await res.json()).toEqual(TOO_OLD);
      }
    }
  });

  test("server at 2: an app that states 2 or more signs in, and its token carries the server's number, not the app's", async () => {
    force(2);
    for (const dataShape of [2, 3, Number.MAX_SAFE_INTEGER]) {
      resetAttempts(); // each round uses the same code and proof again
      const res = await login(post("/api/auth/mobile-login", { ...BASIM, dataShape }));
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(numberIn(body.authToken)).toBe(2);

      const { loginToken } = await (await login(post("/api/auth/mobile-login", { ...AMAL, dataShape }))).json();
      const second = await verify2fa(post("/api/auth/mobile-login/verify-2fa", { loginToken, totpCode: currentCode(), dataShape }));
      expect(second.status).toBe(200);
      expect(numberIn((await second.json()).authToken)).toBe(2);

      const passkey = await login(post("/api/auth/mobile-login", { email: AMAL.email, passkeyToken: passkeyProof(), dataShape }));
      expect(passkey.status).toBe(200);
    }
    // The wrong password is still the wrong password.
    const wrong = await login(post("/api/auth/mobile-login", { ...BASIM, password: "not-it", dataShape: 2 }));
    expect(wrong.status).toBe(401);
  });

  test("a body that is not an object answers what it answered before the number", async () => {
    for (const body of [[], [2], "text", 7]) {
      expect((await login(post("/api/auth/mobile-login", body))).status).toBe(400);
      expect((await verify2fa(post("/api/auth/mobile-login/verify-2fa", body))).status).toBe(400);
    }
  });
});

// Until the password is right, sign-in answers the same for every address and does the same
// password-hash work (lib/signInAnswers.ts); an account's state is told only after the right
// password.
describe("sign-in answers before the password is known to be right", () => {
  const CYRUS = { email: "cyrus@example.test", password: "made-up-password" };
  let authorize: (credentials: Record<string, string>) => Promise<unknown>;
  let compares: ReturnType<typeof spyOn>;
  let limitsOf: (userId: string) => Promise<{ failures: number }>;

  beforeAll(async () => {
    // Other test files replace "@/lib/auth" for the whole run; the real module is loaded
    // under another specifier (as lib/authDemoProvider.test.ts does).
    const real = (await import(
      `${new URL("../../../../lib/auth.ts", import.meta.url).pathname}?answers`
    )) as typeof import("@/lib/auth");
    const provider = real.authOptions.providers[0] as unknown as {
      options: { authorize: (c: Record<string, string>, req: unknown) => Promise<unknown> };
    };
    authorize = (credentials) => provider.options.authorize(credentials, { headers: {} });
    limitsOf = (await import("@/lib/signInLimits")).signInLimitOf;
  });
  beforeEach(() => {
    compares = spyOn(bcrypt, "compare");
  });
  afterEach(() => compares.mockRestore());

  /** The web answer: the Error text NextAuth passes to the sign-in form, or "signed in". */
  const web = async (credentials: Record<string, string>) => {
    try {
      await authorize(credentials);
      return "signed in";
    } catch (error) {
      return (error as Error).message;
    }
  };
  const phone = async (body: unknown) => {
    const res = await login(post("/api/auth/mobile-login", body));
    return { status: res.status, body: await res.json() };
  };

  test("web: an email with no account, or an account with no password, gets the wrong-password answer after a password check", async () => {
    const wrong = await web({ email: "basim@example.test", password: "not-it" });
    expect(wrong).toBe("Invalid email or password");
    expect(compares).toHaveBeenCalledTimes(1);
    for (const email of ["nobody@example.test", "dalia@example.test", "NOBODY@example.test"]) {
      compares.mockClear();
      expect(await web({ email, password: "not-it" })).toBe(wrong);
      expect(compares).toHaveBeenCalledTimes(1);
    }
  });

  test("web: an account waiting for approval hears so only after the right password, and that try is given back", async () => {
    expect(await web({ ...CYRUS, password: "not-it" })).toBe("Invalid email or password");
    expect((await limitsOf("33333333-3333-4333-8333-333333333333")).failures).toBe(1);
    expect(await web(CYRUS)).toBe("Your account has not been approved yet.");
    expect((await limitsOf("33333333-3333-4333-8333-333333333333")).failures).toBe(1);
  });

  test("web: a waiting account's right password gets the wrong-password answer while the account waits", async () => {
    for (let i = 0; i < freeTries; i++) await web({ ...CYRUS, password: "not-it" });
    expect(await web(CYRUS)).toBe("Invalid email or password");
  });

  test("web: an approved account's right password still signs in", async () => {
    expect(await web({ email: "basim@example.test", password: "made-up-password" })).toBe("signed in");
  });

  test("web: a second-step proof that isn't one gets the same answer for every address", async () => {
    for (const email of ["basim@example.test", "nobody@example.test", "cyrus@example.test"]) {
      expect(await web({ email, passkeyToken: "not-a-proof" })).toBe("Invalid passkey authentication");
    }
  });

  test("web: an account waiting for approval hears so after a finished second step", async () => {
    const proof = jwt.sign(
      { userId: "33333333-3333-4333-8333-333333333333", email: CYRUS.email, credentialId: "c-3", authMethod: "passkey" },
      SECRET,
      { expiresIn: "5m", jwtid: crypto.randomUUID() },
    );
    expect(await web({ email: CYRUS.email, passkeyToken: proof })).toBe("Your account has not been approved yet.");
  });

  test("phone: an email with no account, or an account with no password, gets the wrong-password answer after a password check", async () => {
    const wrong = await phone({ email: "basim@example.test", password: "not-it" });
    expect(wrong).toEqual({ status: 401, body: { success: false, error: "Invalid email or password" } });
    expect(compares).toHaveBeenCalledTimes(1);
    for (const email of ["nobody@example.test", "dalia@example.test"]) {
      compares.mockClear();
      expect(await phone({ email, password: "not-it" })).toEqual(wrong);
      expect(compares).toHaveBeenCalledTimes(1);
    }
  });

  test("phone: a second-step proof that isn't one gets the same answer for every address", async () => {
    const known = await phone({ email: "basim@example.test", passkeyToken: "not-a-proof" });
    expect(known).toEqual({ status: 401, body: { success: false, error: "Invalid passkey authentication" } });
    expect(await phone({ email: "nobody@example.test", passkeyToken: "not-a-proof" })).toEqual(known);
  });

  test("phone: an account waiting for approval still signs in to the waiting room, with the same fields", async () => {
    const waiting = await phone(CYRUS);
    const approved = await phone({ email: "basim@example.test", password: "made-up-password" });
    expect(waiting.status).toBe(200);
    expect(Object.keys(waiting.body)).toEqual(Object.keys(approved.body));
    expect(waiting.body.user.authorized).toBe(false);
  });

  test("admin sign-in: an email with no account, or an account with no password, does a password check too", async () => {
    const { verifyOidcLogin } = (await import(
      `${new URL("../../../../lib/oidc-provider.ts", import.meta.url).pathname}?answers`
    )) as typeof import("@/lib/oidc-provider");
    for (const email of ["amal@example.test", "nobody@example.test", "dalia@example.test"]) {
      compares.mockClear();
      expect(await verifyOidcLogin(email, "not-it")).toEqual({ account: null, attempt: null });
      expect(compares).toHaveBeenCalledTimes(1);
    }
  });
});

// Every sign-in starts one staff session, and its tokens name it (lib/sessions/). A sign-in
// whose row can't be written fails with the generic answer and signs nothing.
describe("sign-ins start a staff session", () => {
  const BASIM_ID = "11111111-1111-4111-8111-111111111111";
  const AMAL_ID = "22222222-2222-4222-8222-222222222222";
  const GENERIC = "Something went wrong. Try again.";
  let authorize: (credentials: Record<string, string>, headers?: Record<string, string>) => Promise<unknown>;

  beforeAll(async () => {
    // The real lib/auth.ts, under its own specifier (see "sign-in answers" above).
    const real = (await import(
      `${new URL("../../../../lib/auth.ts", import.meta.url).pathname}?sessions`
    )) as typeof import("@/lib/auth");
    const provider = real.authOptions.providers[0] as unknown as {
      options: { authorize: (c: Record<string, string>, req: unknown) => Promise<unknown> };
    };
    authorize = (credentials, headers = {}) => provider.options.authorize(credentials, { headers });
  });
  beforeEach(() => sessions.rows.clear());

  const fromPhone = (path: string, body: unknown) =>
    new Request(`http://localhost${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "okhttp/4.12.0", "x-forwarded-for": "203.0.113.7" },
      body: JSON.stringify(body),
    });
  const sidOf = (token: string) => (jwt.decode(token) as Record<string, unknown>).sid;

  /** Runs `run` while no session row can be written; answers what was logged. */
  async function withoutRows(run: () => Promise<void>): Promise<string> {
    const s = await import("@/lib/sessions");
    s._useStaffSessionStore({
      ...sessions,
      insert: async () => {
        throw Object.assign(new Error("insert failed for basim@example.test"), { code: "42P01" });
      },
    });
    const errors = spyOn(console, "error").mockImplementation(() => {});
    try {
      await run();
      return errors.mock.calls.map((c) => c.join(" ")).join("\n");
    } finally {
      errors.mockRestore();
      s._useStaffSessionStore(sessions);
    }
  }

  test("a password sign-in: one phone row, named by the token", async () => {
    const res = await login(fromPhone("/api/auth/mobile-login", { email: "basim@example.test", password: "made-up-password", dataShape: 1 }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(sessions.rows.size).toBe(1);
    const [row] = [...sessions.rows.values()];
    expect(row).toMatchObject({
      userId: BASIM_ID,
      kind: "phone",
      deviceLabel: "Firstline on Android",
      lastIp: "203.0.113.7",
      dataShape: 1,
      endedAt: null,
    });
    expect(sidOf(body.authToken)).toBe(row.id);
    expect(body.token).toBe(body.authToken);
  });

  test("with a second step: the password step starts none, the code starts one", async () => {
    const first = await (await login(fromPhone("/api/auth/mobile-login", { email: "amal@example.test", password: "made-up-password" }))).json();
    expect(first.requires2FA).toBe(true);
    expect(sessions.rows.size).toBe(0);
    const res = await verify2fa(fromPhone("/api/auth/mobile-login/verify-2fa", { loginToken: first.loginToken, totpCode: currentCode(), dataShape: 1 }));
    expect(res.status).toBe(200);
    const done = await res.json();
    expect(sessions.rows.size).toBe(1);
    const [row] = [...sessions.rows.values()];
    expect(row).toMatchObject({ userId: AMAL_ID, kind: "phone", dataShape: 1 });
    expect(sidOf(done.authToken)).toBe(row.id);
  });

  test("a web sign-in: one web row from the request's headers, named by the session user", async () => {
    const user = (await authorize(
      { email: "basim@example.test", password: "made-up-password" },
      { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.2 Safari/605.1.15", "x-forwarded-for": "203.0.113.9" },
    )) as { id: string; sessionId?: string };
    expect(sessions.rows.size).toBe(1);
    const [row] = [...sessions.rows.values()];
    expect(row).toMatchObject({ userId: BASIM_ID, kind: "web", deviceLabel: "Safari on Mac", lastIp: "203.0.113.9" });
    expect(user.sessionId).toBe(row.id);
  });

  test("refused tries start none", async () => {
    expect((await login(fromPhone("/api/auth/mobile-login", { email: "basim@example.test", password: "not-it" }))).status).toBe(401);
    expect((await login(fromPhone("/api/auth/mobile-login", { email: "nobody@example.test", password: "not-it" }))).status).toBe(401);
    expect((await login(fromPhone("/api/auth/mobile-login", { email: "basim@example.test", passkeyToken: "not-a-proof" }))).status).toBe(401);
    await expect(authorize({ email: "basim@example.test", password: "not-it" })).rejects.toThrow("Invalid email or password");
    expect(sessions.rows.size).toBe(0);
  });

  test("phone, a row that can't be written: the generic server error, no token, only the error kind logged", async () => {
    let status = 0;
    let body: Record<string, unknown> = {};
    const logged = await withoutRows(async () => {
      const res = await login(fromPhone("/api/auth/mobile-login", { email: "basim@example.test", password: "made-up-password" }));
      status = res.status;
      body = await res.json();
    });
    expect(status).toBe(500);
    expect(body).toEqual({ success: false, error: GENERIC });
    expect(sessions.rows.size).toBe(0);
    expect(logged).toContain("42P01");
    expect(logged).not.toContain("basim@example.test");
  });

  test("phone second step, a row that can't be written: the generic server error, no token", async () => {
    const first = await (await login(fromPhone("/api/auth/mobile-login", { email: "amal@example.test", password: "made-up-password" }))).json();
    expect(first.requires2FA).toBe(true);
    let status = 0;
    let body: Record<string, unknown> = {};
    await withoutRows(async () => {
      const res = await verify2fa(fromPhone("/api/auth/mobile-login/verify-2fa", { loginToken: first.loginToken, totpCode: currentCode() }));
      status = res.status;
      body = await res.json();
    });
    expect(status).toBe(500);
    expect(body).toEqual({ success: false, error: GENERIC });
    expect(sessions.rows.size).toBe(0);
  });

  test("web, a row that can't be written: the sign-in fails with the generic answer", async () => {
    let answer = "signed in";
    const logged = await withoutRows(async () => {
      try {
        await authorize({ email: "basim@example.test", password: "made-up-password" });
      } catch (error) {
        answer = (error as Error).message;
      }
    });
    expect(answer).toBe(GENERIC);
    expect(sessions.rows.size).toBe(0);
    expect(logged).not.toContain("basim@example.test");
  });
});
