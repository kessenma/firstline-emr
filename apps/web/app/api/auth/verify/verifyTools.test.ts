// The Verify-Auth tool's routes (authenticator code, passkey, Zitadel probe):
// - each answers 401 to a visitor without a session and 403 to staff who are not
//   administrators, before it reads anything;
// - the code check counts wrong codes on the account's one limit on tries
//   (lib/signInLimits.ts): an account that waits at sign-in waits here, and
//   wrong codes here make sign-in wait, after the same free tries; a code that
//   worked here is used up.
// Stand-ins for the session (lib/testing/dalStandIn.ts) and the database
// (lib/testing/routeDb.ts); both hand over to the real modules after this file.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { join } from "node:path";
import { TOTP } from "otpauth";
import * as schemaModule from "@/db/schema";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { paramsOf, sharedDbStandIn } from "@/lib/testing/routeDb";

process.env.TOTP_ENCRYPTION_KEY = "c".repeat(64);

const ADMIN = "11111111-1111-4111-8111-111111111111";
const STAFF = "22222222-2222-4222-8222-222222222222";
const RAMI = "33333333-3333-4333-8333-333333333333";
const RAMI_EMAIL = "rami@example.test";

let session: { userId: string; email: string; isAdmin: boolean } | null = null;
const reads: string[] = [];
let ramiTotp: Record<string, unknown> | null = null;

const fakeDb = {
  query: {
    users: {
      findFirst: async (args: { where: unknown }) => {
        reads.push("users");
        const p = paramsOf(args.where);
        return p.includes(RAMI_EMAIL) || p.includes(RAMI)
          ? { id: RAMI, email: RAMI_EMAIL, firstName: "Rami" }
          : undefined;
      },
    },
    totpCredentials: {
      findFirst: async (args: { where: unknown }) => {
        reads.push("totp_credentials");
        return paramsOf(args.where).includes(RAMI) && ramiTotp ? { ...ramiTotp } : undefined;
      },
    },
    passkeyCredentials: {
      findFirst: async () => {
        reads.push("passkey_credentials");
        return undefined;
      },
    },
  },
  select: () => {
    throw new Error("not expected");
  },
};

const dbStandIn = sharedDbStandIn(fakeDb);
mock.module("@/db", () => ({ ...schemaModule, ...dbStandIn.connStandIn }));
mock.module("@/db/connection", () => dbStandIn.connStandIn);
const dal = dalStandIn(() => session);
mock.module("@/lib/dal", () => dal.module);

type Handler = (req: Request) => Promise<Response>;
let totpCheck: Handler;
let passkeyCheck: Handler;
let zitadelCheck: Handler;
let limitsApi: typeof import("@/lib/signInLimits");
let limits: ReturnType<typeof import("@/lib/signInLimits").memorySignInLimitStore>;
let encrypt: (raw: string) => { encrypted: string; iv: string; tag: string };
const realFetch = globalThis.fetch;
const fetched: string[] = [];

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  // Own copies (query string), so no other file's stand-ins are kept in them.
  const t = await import(`${join(import.meta.dir, "totp/route.ts")}?verifyTools`);
  const z = await import(`${join(import.meta.dir, "zitadel/route.ts")}?verifyTools`);
  const p = await import(`${join(import.meta.dir, "../webauthn/verify-test/route.ts")}?verifyTools`);
  totpCheck = (req) => t.POST(new NextRequest(req));
  passkeyCheck = (req) => p.POST(new NextRequest(req));
  zitadelCheck = (req) => z.GET(req);
  // Tries and used codes are counted in memory here.
  limitsApi = await import("@/lib/signInLimits");
  limits = limitsApi.memorySignInLimitStore();
  limitsApi._useSignInLimitStore(limits);
  encrypt = (await import("@/lib/totp")).encryptSecret;
  globalThis.fetch = (async (url: string) => {
    fetched.push(String(url));
    return new Response("{}", { status: 503 });
  }) as unknown as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = realFetch;
  dbStandIn.handOver();
  dal.handOver();
  limitsApi._useSignInLimitStore(null);
});

let raw = "";
beforeEach(() => {
  process.env.TOTP_ENCRYPTION_KEY = "c".repeat(64);
  session = null;
  reads.length = 0;
  fetched.length = 0;
  limits.rows.clear();
  raw = new TOTP({ digits: 6, period: 30, algorithm: "SHA1" }).secret.base32;
  const e = encrypt(raw);
  ramiTotp = {
    id: "totp-rami",
    userId: RAMI,
    encryptedSecret: e.encrypted,
    encryptionIv: e.iv,
    encryptionTag: e.tag,
    isActive: true,
    isVerified: true,
  };
});

const codeFor = (offsetSeconds = 0) =>
  new TOTP({ secret: raw, digits: 6, period: 30, algorithm: "SHA1" }).generate({
    timestamp: Date.now() + offsetSeconds * 1000,
  });

/** A 6-digit code that is not valid for Rami's secret right now. */
function wrongCode(): string {
  const near = new Set([-60, -30, 0, 30, 60].map((s) => codeFor(s)));
  for (let n = 0; ; n++) {
    const candidate = String(n).padStart(6, "0");
    if (!near.has(candidate)) return candidate;
  }
}

const post = (path: string, body: unknown) =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const checkCode = (code: string) => totpCheck(post("/api/auth/verify/totp", { email: RAMI_EMAIL, code }));

const asAdmin = () => (session = { userId: ADMIN, email: "admin@example.test", isAdmin: true });
const asStaff = () => (session = { userId: STAFF, email: "staff@example.test", isAdmin: false });

describe("Verify-Auth routes need an administrator", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["code check", () => checkCode(codeFor())],
    ["passkey check", () => passkeyCheck(post("/api/auth/webauthn/verify-test", { credential: { id: "x" }, challengeToken: "x" }))],
    ["Zitadel probe", () => zitadelCheck(new Request("http://localhost/api/auth/verify/zitadel"))],
  ];

  for (const [name, call] of calls) {
    test(`${name}: 401 without a session, before reading anything`, async () => {
      const res = await call();
      expect(res.status).toBe(401);
      expect(reads).toEqual([]);
      expect(fetched).toEqual([]);
    });

    test(`${name}: 403 for staff who are not administrators`, async () => {
      asStaff();
      const res = await call();
      expect(res.status).toBe(403);
      expect(reads).toEqual([]);
      expect(fetched).toEqual([]);
    });
  }

  test("an administrator gets each check's own answer", async () => {
    asAdmin();
    expect(await (await checkCode(codeFor())).json()).toEqual({ ok: true });
    const passkey = await passkeyCheck(post("/api/auth/webauthn/verify-test", {}));
    expect(passkey.status).toBe(400); // past the check: the body is missing its credential
    const probe = await zitadelCheck(new Request("http://localhost/api/auth/verify/zitadel"));
    expect(probe.status).toBe(200);
    expect((await probe.json()).reachable).toBe(false);
    expect(fetched.length).toBe(1);
  });
});

describe("the code check uses the account's one limit on tries", () => {
  const free = () => limitsApi.SIGN_IN_LIMIT_DEFAULTS.freeTries;
  const waiting = async () => {
    const view = await limitsApi.signInLimitOf(RAMI);
    return view.locked || view.waitUntil !== null;
  };
  /** A wrong try at sign-in (any path) for Rami. */
  const wrongAtSignIn = async () => {
    const t = await limitsApi.startSignInTry({ account: RAMI });
    await limitsApi.noteSignIn(t, "failure", { path: "web", factor: "password" });
  };

  test("wrong codes here make the account's sign-in wait after the free tries, and then a right code is refused too", async () => {
    asAdmin();
    for (let i = 0; i < free(); i++) {
      expect(await waiting()).toBe(false);
      const res = await checkCode(wrongCode());
      expect((await res.json()).ok).toBe(false);
    }
    expect(await waiting()).toBe(true);
    const blocked = await checkCode(codeFor());
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error).toContain("Too many wrong codes");
  });

  test("an account that waits at sign-in waits here", async () => {
    asAdmin();
    for (let i = 0; i < free(); i++) await wrongAtSignIn();
    const res = await checkCode(codeFor());
    expect(res.status).toBe(429);
  });

  test("a right code clears the count, as at sign-in", async () => {
    asAdmin();
    for (let i = 0; i < free() - 1; i++) await wrongAtSignIn();
    expect(await (await checkCode(codeFor())).json()).toEqual({ ok: true });
    for (let i = 0; i < free() - 1; i++) await wrongAtSignIn();
    expect(await waiting()).toBe(false);
  });

  test("a code that worked here is used up: the same code is refused the second time", async () => {
    asAdmin();
    const code = codeFor();
    expect(await (await checkCode(code)).json()).toEqual({ ok: true });
    expect((await (await checkCode(code)).json()).ok).toBe(false);
  });
});
