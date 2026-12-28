// Authenticator routes with a stand-in database: setup (/api/auth/totp/setup +
// verify-setup), the status and test answers, and removal (DELETE
// /api/auth/totp).
//
// - An existing account gets an authenticator only from its own session (web
//   cookie or Bearer token) or with the second-step setup token while it has
//   none; the account comes from the signed setup token, never from the body.
// - An email without an account (signup) still gets the checked secret back,
//   and nothing is stored.
// - Status and test answer only for the signed-in account.
// - Removal needs the session plus a current code or the password, and keeps
//   the last second step when the server requires one.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
// Every session token names an open staff session (lib/sessions/).
import { stopTestSessions, testSessionId } from "@/lib/testing/sessionTokens";
import { getTableName } from "drizzle-orm";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { TOTP } from "otpauth";
import { CLINICIAN } from "@firstline/shared/user";

const SECRET = "test-jwt-secret-for-totp-setup-0123456789";
process.env.JWT_SECRET = SECRET;
process.env.TOTP_ENCRYPTION_KEY = "b".repeat(64);

const RAMI = "44444444-4444-4444-8444-444444444444";
const LINA = "55555555-5555-4555-8555-555555555555";
const NEW_EMAIL = "new.person@example.test";

interface UserRow {
  id: string;
  email: string;
  password: string | null;
  authorized: boolean;
  tokenVersion: number;
  accountType: string;
  doctorSpecialty: string[];
  admin: null;
  twoFactorStatus: string | null;
  twoFactorGraceDeadline: Date | null;
}
interface TotpRow {
  id: string;
  userId: string;
  encryptedSecret: string;
  encryptionIv: string;
  encryptionTag: string;
  isActive: boolean;
  isVerified: boolean;
}

const state = {
  users: [] as UserRow[],
  totp: [] as TotpRow[],
  passkeys: [] as { userId: string; isActive: boolean }[],
  /** Accounts with an administrator's temporary code waiting (lib/recoveryCodes.ts). */
  temporaryCodeWaiting: [] as string[],
  logs: [] as Record<string, unknown>[],
};

/** The first user id or email found in a drizzle where clause. */
function keyIn(where: unknown): string | undefined {
  const known = new Set(state.users.flatMap((u) => [u.id, u.email]));
  const seen = new WeakSet<object>();
  let found: string | undefined;
  const walk = (v: unknown, d: number) => {
    if (found || d > 8 || v === null || v === undefined) return;
    if (typeof v === "string" && (known.has(v) || /^[0-9a-f-]{36}$/.test(v))) found = v;
    else if (typeof v === "object") {
      if (seen.has(v as object)) return;
      seen.add(v as object);
      for (const k of Object.keys(v as object)) walk((v as Record<string, unknown>)[k], d + 1);
    }
  };
  walk(where, 0);
  return found;
}

const activeTotpOf = (userId: string | undefined) =>
  state.totp.find((t) => t.userId === userId && t.isActive && t.isVerified);

function selectRows(table: string, where: unknown): unknown[] {
  const key = keyIn(where);
  if (table === "passkey_credentials") {
    return [{ count: state.passkeys.filter((p) => p.userId === key && p.isActive).length }];
  }
  if (table === "totp_credentials") {
    return [{ count: activeTotpOf(key) ? 1 : 0 }];
  }
  if (table === "two_factor_recovery_codes") {
    return [{ count: key && state.temporaryCodeWaiting.includes(key) ? 1 : 0 }];
  }
  return []; // staff bot settings and links: no Telegram sign-in here
}

const fakeDb = {
  query: {
    users: {
      findFirst: async (args: { where: unknown }) => {
        const key = keyIn(args.where);
        const row = state.users.find((u) => u.id === key || u.email === key);
        return row ? { ...row } : undefined;
      },
    },
    totpCredentials: {
      findFirst: async (args: { where: unknown }) => {
        const row = activeTotpOf(keyIn(args.where));
        return row ? { ...row } : undefined;
      },
    },
  },
  select: () => ({
    from: (table: unknown) => ({
      where: (where: unknown) => {
        const rows = selectRows(getTableName(table as never), where);
        return Object.assign(Promise.resolve(rows), { limit: async () => rows });
      },
    }),
  }),
  update: (table: unknown) => ({
    set: (values: Record<string, unknown>) => ({
      where: async (where: unknown) => {
        const name = getTableName(table as never);
        const key = keyIn(where);
        if (name === "totp_credentials") {
          for (const t of state.totp) if (t.userId === key) Object.assign(t, { isActive: values.isActive ?? t.isActive });
        } else if (name === "users") {
          const u = state.users.find((row) => row.id === key);
          if (u) Object.assign(u, values);
        }
        return [];
      },
    }),
  }),
  insert: (table: unknown) => ({
    values: async (row: Record<string, unknown>) => {
      const name = getTableName(table as never);
      if (name === "totp_credentials") {
        state.totp.push({ id: `totp-${state.totp.length + 1}`, ...(row as Omit<TotpRow, "id">) });
      } else if (name === "user_profile_logs") {
        state.logs.push(row);
      }
    },
  }),
};

let webSessionUser: string | null = null;

mock.module("@/db/connection", () => ({ pool: {}, db: fakeDb }));
mock.module("@/db", () => ({ pool: {}, db: fakeDb }));
mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
mock.module("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
mock.module("next-auth/next", () => ({
  getServerSession: async () => (webSessionUser ? { user: { id: webSessionUser, email: "" } } : null),
}));
mock.module("@/lib/auth", () => ({ authOptions: {} }));

type Handler = (req: Request) => Promise<Response>;
let setup: Handler;
let verifySetup: Handler;
let status: Handler;
let testCode: Handler;
let remove: Handler;
let bearerFor: (userId: string) => string;
let setupTokenFor: (userId: string) => string;
let encrypt: (raw: string) => { encrypted: string; iv: string; tag: string };
let resetCodeLimit: () => void;
let freeTries = 0;
let PASSWORD_HASH = "";

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  const s = await import("./setup/route");
  const v = await import("./verify-setup/route");
  const t = await import("./test/route");
  const d = await import("./route");
  const st = await import("../2fa/status/route");
  setup = (req) => s.POST(new NextRequest(req));
  verifySetup = (req) => v.POST(new NextRequest(req));
  testCode = (req) => t.POST(new NextRequest(req));
  remove = (req) => d.DELETE(new NextRequest(req));
  status = (req) => st.GET(new NextRequest(req));
  const { signSessionToken } = await import("@/lib/sessionToken");
  bearerFor = (id) => signSessionToken({ id, email: `${id}@example.test`, sessionId: testSessionId(id) }, 0);
  const { signSecondStepSetupToken } = await import("@/lib/secondStepSetup");
  setupTokenFor = (id) => signSecondStepSetupToken(id, SECRET)!;
  const totp = await import("@/lib/totp");
  encrypt = totp.encryptSecret;
  // Tries and used codes are counted in memory here (lib/signInLimits.ts).
  const signInLimits = await import("@/lib/signInLimits");
  const limits = signInLimits.memorySignInLimitStore();
  signInLimits._useSignInLimitStore(limits);
  resetCodeLimit = () => limits.rows.clear();
  freeTries = signInLimits.SIGN_IN_LIMIT_DEFAULTS.freeTries;
  PASSWORD_HASH = await bcrypt.hash("correct horse battery", 4);
});

afterAll(async () => (await import("@/lib/signInLimits"))._useSignInLimitStore(null));

const savedEnv = { ...process.env };
beforeEach(() => {
  process.env.JWT_SECRET = SECRET;
  process.env.TOTP_ENCRYPTION_KEY = "b".repeat(64);
  delete process.env.REQUIRE_2FA_LOGIN;
  webSessionUser = null;
  resetCodeLimit();
  const common = {
    authorized: true,
    tokenVersion: 0,
    accountType: CLINICIAN,
    doctorSpecialty: [],
    admin: null,
    twoFactorStatus: null,
    twoFactorGraceDeadline: null,
  };
  state.users = [
    { id: RAMI, email: "rami@example.test", password: PASSWORD_HASH, ...common },
    { id: LINA, email: "lina@example.test", password: PASSWORD_HASH, ...common },
  ];
  state.totp = [];
  state.passkeys = [];
  state.temporaryCodeWaiting = [];
  state.logs = [];
});

afterEach(() => {
  for (const k of ["REQUIRE_2FA_LOGIN", "SKIP_2FA_IN_DEV"]) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

const request = (method: string, path: string, body?: unknown, bearer?: string) =>
  new Request(`http://localhost${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const codeFor = (rawSecret: string, offsetSeconds = 0) =>
  new TOTP({ secret: rawSecret, digits: 6, period: 30, algorithm: "SHA1" }).generate({
    timestamp: Date.now() + offsetSeconds * 1000,
  });

/** A 6-digit code that is not valid for this secret right now. */
function wrongCodeFor(rawSecret: string): string {
  const near = new Set([-60, -30, 0, 30, 60].map((s) => codeFor(rawSecret, s)));
  for (let n = 0; ; n++) {
    const candidate = String(n).padStart(6, "0");
    if (!near.has(candidate)) return candidate;
  }
}

/** Give an account a working authenticator; returns its raw secret. */
function giveAuthenticator(userId: string): string {
  const raw = new TOTP({ digits: 6, period: 30, algorithm: "SHA1" }).secret.base32;
  const e = encrypt(raw);
  state.totp.push({
    id: `totp-existing-${userId}`,
    userId,
    encryptedSecret: e.encrypted,
    encryptionIv: e.iv,
    encryptionTag: e.tag,
    isActive: true,
    isVerified: true,
  });
  return raw;
}

async function startSetup(body: Record<string, unknown>, bearer?: string) {
  const res = await setup(request("POST", "/api/auth/totp/setup", body, bearer));
  return { res, body: (await res.json()) as { setupToken?: string; manualEntryKey?: string; error?: string } };
}

async function finishSetup(
  setupToken: string,
  extra: Record<string, unknown> = {},
  bearer?: string,
) {
  const { rawSecret } = jwt.decode(setupToken) as { rawSecret: string };
  return verifySetup(
    request("POST", "/api/auth/totp/verify-setup", { code: codeFor(rawSecret), setupToken, ...extra }, bearer),
  );
}

/** A setup token as servers issued them before the account was carried in it. */
function earlierSetupToken(email: string) {
  const raw = new TOTP({ digits: 6, period: 30, algorithm: "SHA1" }).secret.base32;
  const e = encrypt(raw);
  return jwt.sign(
    {
      encryptedSecret: e.encrypted,
      encryptionIv: e.iv,
      encryptionTag: e.tag,
      rawSecret: raw,
      email,
      purpose: "totp_setup",
    },
    SECRET,
    { expiresIn: "15m" },
  );
}

describe("authenticator setup for an existing account", () => {
  test("without a session or setup token: setup start is refused (401)", async () => {
    const { res, body } = await startSetup({ email: "rami@example.test" });
    expect(res.status).toBe(401);
    expect(body.setupToken).toBeUndefined();
  });

  test("verify-setup with an email-only token and no session stores nothing (401)", async () => {
    const res = await finishSetup(earlierSetupToken("rami@example.test"));
    expect(res.status).toBe(401);
    expect(state.totp).toEqual([]);
    expect(state.logs).toEqual([]);
  });

  test("another account's session is refused at both steps (403)", async () => {
    const started = await startSetup({ email: "rami@example.test" }, bearerFor(LINA));
    expect(started.res.status).toBe(403);

    // A setup token issued to Rami's own session can't be finished by Lina
    const own = await startSetup({}, bearerFor(RAMI));
    const res = await finishSetup(own.body.setupToken!, {}, bearerFor(LINA));
    expect(res.status).toBe(403);
    expect(state.totp).toEqual([]);
  });

  test("another account's setup token is refused (403)", async () => {
    const { res } = await startSetup({ email: "rami@example.test", registrationToken: setupTokenFor(LINA) });
    expect(res.status).toBe(403);
    const late = await finishSetup(earlierSetupToken("rami@example.test"), {
      registrationToken: setupTokenFor(LINA),
    });
    expect(late.status).toBe(403);
    expect(state.totp).toEqual([]);
  });

  test("the account's own session (phone Bearer token) sets it up", async () => {
    const started = await startSetup({ email: "rami@example.test" }, bearerFor(RAMI));
    expect(started.res.status).toBe(200);
    expect((jwt.decode(started.body.setupToken!) as { userId: string }).userId).toBe(RAMI);

    const res = await finishSetup(started.body.setupToken!, {}, bearerFor(RAMI));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ verified: true });
    expect(state.totp.filter((t) => t.isActive).map((t) => t.userId)).toEqual([RAMI]);
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toMatchObject({ userId: RAMI, changedBy: RAMI, isAdminAction: false });
  });

  test("the web session cookie works too, without an email in the body", async () => {
    webSessionUser = RAMI;
    const started = await startSetup({});
    expect(started.res.status).toBe(200);
    const res = await finishSetup(started.body.setupToken!);
    expect(res.status).toBe(200);
    expect(activeTotpOf(RAMI)).toBeDefined();
  });

  test("the account's own session can replace its authenticator", async () => {
    giveAuthenticator(RAMI);
    const started = await startSetup({}, bearerFor(RAMI));
    const res = await finishSetup(started.body.setupToken!, {}, bearerFor(RAMI));
    expect(res.status).toBe(200);
    expect(state.totp.filter((t) => t.userId === RAMI && t.isActive)).toHaveLength(1);
    expect(state.totp.find((t) => t.id === `totp-existing-${RAMI}`)!.isActive).toBe(false);
  });

  test("the setup token adds the first authenticator once, then no more", async () => {
    const token = setupTokenFor(RAMI);
    const started = await startSetup({ email: "rami@example.test", registrationToken: token });
    expect(started.res.status).toBe(200);
    const first = await finishSetup(started.body.setupToken!, { registrationToken: token });
    expect(first.status).toBe(200);
    expect(activeTotpOf(RAMI)).toBeDefined();

    // Now the account has one: the same token no longer counts
    const again = await startSetup({ email: "rami@example.test", registrationToken: token });
    expect(again.res.status).toBe(403);
    const replay = await finishSetup(started.body.setupToken!, { registrationToken: token });
    expect(replay.status).toBe(403);
    expect(state.totp.filter((t) => t.userId === RAMI)).toHaveLength(1);
  });

  test("a passkey account without a session or setup token is refused (401)", async () => {
    state.passkeys.push({ userId: RAMI, isActive: true });
    const res = await finishSetup(earlierSetupToken("rami@example.test"));
    expect(res.status).toBe(401);
    expect(state.totp).toEqual([]);
  });

  test("the signed-in passkey account can add one", async () => {
    state.passkeys.push({ userId: RAMI, isActive: true });
    const started = await startSetup({}, bearerFor(RAMI));
    const res = await finishSetup(started.body.setupToken!, {}, bearerFor(RAMI));
    expect(res.status).toBe(200);
    expect(activeTotpOf(RAMI)).toBeDefined();
  });

  test("while an administrator's temporary code waits, only the account's session sets one up", async () => {
    const token = setupTokenFor(RAMI);
    const started = await startSetup({ email: "rami@example.test", registrationToken: token });
    expect(started.res.status).toBe(200);
    state.temporaryCodeWaiting.push(RAMI);

    // The setup token handed out earlier no longer counts
    const withToken = await finishSetup(started.body.setupToken!, { registrationToken: token });
    expect(withToken.status).toBe(403);
    expect((await withToken.json()).error).toContain("Sign in first");
    const bare = await finishSetup(started.body.setupToken!);
    expect(bare.status).toBe(401);
    expect(state.totp).toEqual([]);
    expect(state.logs).toEqual([]);

    // Signed in (after the temporary code was used at sign-in, or still waiting): allowed
    const own = await finishSetup(started.body.setupToken!, {}, bearerFor(RAMI));
    expect(own.status).toBe(200);
    expect(activeTotpOf(RAMI)).toBeDefined();

    // Another account's temporary code changes nothing for this one
    state.temporaryCodeWaiting = [LINA];
    state.totp = [];
    const fresh = await startSetup({ email: "rami@example.test", registrationToken: token });
    const other = await finishSetup(fresh.body.setupToken!, { registrationToken: token });
    expect(other.status).toBe(200);
  });

  test("a wrong code stores nothing", async () => {
    const started = await startSetup({}, bearerFor(RAMI));
    const { rawSecret } = jwt.decode(started.body.setupToken!) as { rawSecret: string };
    const res = await verifySetup(
      request(
        "POST",
        "/api/auth/totp/verify-setup",
        { code: wrongCodeFor(rawSecret), setupToken: started.body.setupToken },
        bearerFor(RAMI),
      ),
    );
    expect(res.status).toBe(400);
    expect(state.totp).toEqual([]);
  });

  test("the userId in the body never picks the account", async () => {
    const res = await verifySetup(
      request("POST", "/api/auth/totp/verify-setup", { code: "123456", userId: RAMI }),
    );
    expect(res.status).toBe(401);
    const other = await verifySetup(
      request("POST", "/api/auth/totp/verify-setup", { code: "123456", userId: RAMI }, bearerFor(LINA)),
    );
    expect(other.status).toBe(403);
  });
});

describe("authenticator setup during signup (email without an account)", () => {
  test("works without a session and hands the secret back unsaved", async () => {
    const started = await startSetup({ email: NEW_EMAIL });
    expect(started.res.status).toBe(200);
    expect((jwt.decode(started.body.setupToken!) as { userId: unknown }).userId).toBeNull();

    const res = await finishSetup(started.body.setupToken!);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.verified).toBe(true);
    expect(Object.keys(body.totpCredentialData).sort()).toEqual([
      "encryptedSecret",
      "encryptionIv",
      "encryptionTag",
    ]);
    expect(state.totp).toEqual([]);
    expect(state.logs).toEqual([]);
  });

  test("an email-only token from before the update still works for a new email", async () => {
    const res = await finishSetup(earlierSetupToken(NEW_EMAIL));
    expect(res.status).toBe(200);
    expect((await res.json()).totpCredentialData).toBeDefined();
    expect(state.totp).toEqual([]);
  });
});

describe("second-step status", () => {
  test("anonymous callers get no per-email answer", async () => {
    giveAuthenticator(RAMI);
    const res = await status(request("GET", "/api/auth/2fa/status?email=rami%40example.test"));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.hasTotp).toBeUndefined();
    expect(body.hasPasskey).toBeUndefined();
  });

  test("answers for the signed-in account, whatever email is asked about", async () => {
    giveAuthenticator(RAMI);
    const own = await status(request("GET", "/api/auth/2fa/status", undefined, bearerFor(LINA)));
    expect(own.status).toBe(200);
    expect((await own.json()).hasTotp).toBe(false);

    const asked = await status(
      request("GET", "/api/auth/2fa/status?email=rami%40example.test", undefined, bearerFor(LINA)),
    );
    expect((await asked.json()).hasTotp).toBe(false);

    const rami = await status(request("GET", "/api/auth/2fa/status", undefined, bearerFor(RAMI)));
    expect(await rami.json()).toMatchObject({ hasTotp: true, hasPasskey: false });
  });
});

describe("test authenticator", () => {
  test("needs the session and checks only that account's authenticator", async () => {
    const raw = giveAuthenticator(RAMI);
    const anonymous = await testCode(
      request("POST", "/api/auth/totp/test", { email: "rami@example.test", code: codeFor(raw) }),
    );
    expect(anonymous.status).toBe(401);

    const lina = await testCode(
      request("POST", "/api/auth/totp/test", { email: "rami@example.test", code: codeFor(raw) }, bearerFor(LINA)),
    );
    expect(lina.status).toBe(400); // Lina has none; Rami's is never consulted

    const rami = await testCode(request("POST", "/api/auth/totp/test", { code: codeFor(raw) }, bearerFor(RAMI)));
    expect(await rami.json()).toEqual({ valid: true });
  });
});

describe("removing the authenticator", () => {
  const del = (body: unknown, bearer?: string) => remove(request("DELETE", "/api/auth/totp", body, bearer));

  test("needs a session (401)", async () => {
    const raw = giveAuthenticator(RAMI);
    const res = await del({ code: codeFor(raw) });
    expect(res.status).toBe(401);
    expect(activeTotpOf(RAMI)).toBeDefined();
  });

  test("needs a code or the password (400)", async () => {
    giveAuthenticator(RAMI);
    const res = await del({}, bearerFor(RAMI));
    expect(res.status).toBe(400);
    expect(activeTotpOf(RAMI)).toBeDefined();
  });

  test("a wrong code or password keeps it", async () => {
    const raw = giveAuthenticator(RAMI);
    expect((await del({ code: wrongCodeFor(raw) }, bearerFor(RAMI))).status).toBe(400);
    expect((await del({ password: "not the password" }, bearerFor(RAMI))).status).toBe(400);
    expect(activeTotpOf(RAMI)).toBeDefined();
    expect(state.logs).toEqual([]);
  });

  test("wrong codes stop after the sign-in limit", async () => {
    const raw = giveAuthenticator(RAMI);
    for (let i = 0; i < freeTries; i++) await del({ code: wrongCodeFor(raw) }, bearerFor(RAMI));
    const res = await del({ code: codeFor(raw) }, bearerFor(RAMI));
    expect(res.status).toBe(429);
    expect(activeTotpOf(RAMI)).toBeDefined();
  });

  test("session plus a current code removes it and logs the change", async () => {
    const raw = giveAuthenticator(RAMI);
    state.users[0].twoFactorStatus = "active";
    const res = await del({ code: codeFor(raw) }, bearerFor(RAMI));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ removed: true });
    expect(activeTotpOf(RAMI)).toBeUndefined();
    expect(state.users[0].twoFactorStatus).toBeNull();
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toMatchObject({ userId: RAMI, changedBy: RAMI });
  });

  test("session plus the password removes it", async () => {
    giveAuthenticator(RAMI);
    webSessionUser = RAMI;
    const res = await del({ password: "correct horse battery" });
    expect(res.status).toBe(200);
    expect(activeTotpOf(RAMI)).toBeUndefined();
  });

  test("only the signed-in account's own authenticator", async () => {
    const raw = giveAuthenticator(RAMI);
    const res = await del({ code: codeFor(raw) }, bearerFor(LINA));
    expect(res.status).toBe(404);
    expect(activeTotpOf(RAMI)).toBeDefined();
  });

  test("keeps the last second step when the server requires one", async () => {
    process.env.REQUIRE_2FA_LOGIN = "true";
    process.env.SKIP_2FA_IN_DEV = "false";
    const raw = giveAuthenticator(RAMI);
    const refused = await del({ code: codeFor(raw) }, bearerFor(RAMI));
    expect(refused.status).toBe(409);
    expect(activeTotpOf(RAMI)).toBeDefined();

    // With a passkey left it may go
    state.passkeys.push({ userId: RAMI, isActive: true });
    const res = await del({ code: codeFor(raw) }, bearerFor(RAMI));
    expect(res.status).toBe(200);
    expect(activeTotpOf(RAMI)).toBeUndefined();
  });

  test("the demo blocks removal like the other second-step changes", async () => {
    const { demoDecision } = await import("@/lib/demo/policy");
    expect(demoDecision("DELETE", "/api/auth/totp")).toBe("block");
    expect(demoDecision("POST", "/api/auth/totp/verify-setup")).toBe("block");
  });
});

afterAll(() => stopTestSessions());
