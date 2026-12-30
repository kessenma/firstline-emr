// Passkey registration (/api/auth/webauthn/register/options and /verify) with
// a stand-in database: an existing account gets a passkey only from its own
// session (web cookie or Bearer token) or the registration token signup hands
// out while it has no passkey; the account never comes from the request body;
// an email without an account still gets the temporary-id flow (nothing stored).
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
// Every session token names an open staff session (lib/sessions/).
import { stopTestSessions, testSessionId } from "@/lib/testing/sessionTokens";
import { getTableName } from "drizzle-orm";
import * as realWebauthn from "@simplewebauthn/server";
import { CLINICIAN } from "@firstline/shared/user";

process.env.JWT_SECRET = "test-jwt-secret-for-passkey-register-0123456789";
process.env.NEXTAUTH_SECRET = "test-nextauth-secret-for-passkey-register-01";

interface Row {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  authorized: boolean;
  tokenVersion: number;
  accountType: string;
  doctorSpecialty: string[];
  admin: null;
}

const NOOR = "aaaaaaaa-1111-4111-8111-111111111111";
const SAMI = "bbbbbbbb-2222-4222-8222-222222222222";
const NEW_STAFF = "cccccccc-3333-4333-8333-333333333333";

const state = {
  users: [] as Row[],
  passkeys: [] as { userId: string; credentialId: string; isActive: boolean }[],
  inserted: [] as Record<string, unknown>[],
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

const fakeDb = {
  query: {
    users: {
      findFirst: async (args: { where: unknown }) => {
        const key = keyIn(args.where);
        const row = state.users.find((u) => u.id === key || u.email === key);
        return row ? { ...row } : undefined;
      },
    },
    passkeyCredentials: {
      findMany: async (args: { where: unknown }) => {
        const key = keyIn(args.where);
        return state.passkeys
          .filter((p) => p.userId === key && p.isActive)
          .map((p) => ({ id: p.credentialId, credentialId: p.credentialId, transports: [] }));
      },
    },
  },
  insert: (table: unknown) => ({
    values: async (row: Record<string, unknown>) => {
      const name = getTableName(table as never);
      state.inserted.push({ table: name, ...row });
      if (name === "passkey_credentials") {
        state.passkeys.push({
          userId: row.userId as string,
          credentialId: row.credentialId as string,
          isActive: true,
        });
      }
    },
  }),
};

// The browser's cookies for the next request (and what the route sets).
const jar = new Map<string, string>();
let webSessionUser: string | null = null;

mock.module("@/db", () => ({ pool: {}, db: fakeDb }));
mock.module("@/db/connection", () => ({ pool: {}, db: fakeDb }));
mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
mock.module("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
mock.module("next-auth/next", () => ({
  getServerSession: async () => (webSessionUser ? { user: { id: webSessionUser, email: "" } } : null),
}));
mock.module("@/lib/auth", () => ({ authOptions: {} }));

// Stand-in for the authenticator check only (a real one needs a device);
// everything else, and every later test file, gets the real library.
const real = { ...realWebauthn };
let fakeVerify = true;
const checkedChallenges: string[] = [];
mock.module("@simplewebauthn/server", () => ({
  ...real,
  verifyRegistrationResponse: async (opts: { expectedChallenge: string; response: { id: string } }) => {
    if (!fakeVerify) return real.verifyRegistrationResponse(opts as never);
    checkedChallenges.push(opts.expectedChallenge);
    return {
      verified: true,
      registrationInfo: {
        credential: { id: opts.response.id, publicKey: new Uint8Array([1, 2, 3]), counter: 0 },
        credentialDeviceType: "multiDevice",
        credentialBackedUp: true,
        aaguid: "00000000-0000-0000-0000-000000000000",
      },
    };
  },
}));

let options: (req: Request) => Promise<Response>;
let verify: (req: Request) => Promise<Response>;
let bearerFor: (id: string) => string;
let registrationTokenFor: (id: string) => string;

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  const o = await import("./options/route");
  const v = await import("./verify/route");
  options = (req) => o.POST(new NextRequest(req));
  verify = (req) => v.POST(new NextRequest(req));
  const { signSessionToken } = await import("@/lib/sessionToken");
  bearerFor = (id) => signSessionToken({ id, email: `${id}@example.test`, sessionId: testSessionId(id) }, 0);
  const { signSecondStepSetupToken } = await import("@/lib/secondStepSetup");
  registrationTokenFor = (id) => signSecondStepSetupToken(id)!;
});

afterAll(() => {
  fakeVerify = false;
});

beforeEach(() => {
  const common = { authorized: true, tokenVersion: 0, accountType: CLINICIAN, doctorSpecialty: [], admin: null };
  state.users = [
    { ...common, id: NOOR, email: "noor@example.test", firstName: "Noor", lastName: "Test" },
    { ...common, id: SAMI, email: "sami@example.test", firstName: "Sami", lastName: "Test" },
    // Just signed up, waiting for approval
    { ...common, id: NEW_STAFF, email: "new@example.test", firstName: "New", lastName: "Staff", authorized: false },
  ];
  state.passkeys = [{ userId: NOOR, credentialId: "noor-laptop", isActive: true }];
  state.inserted = [];
  jar.clear();
  webSessionUser = null;
  checkedChallenges.length = 0;
});

const post = (path: string, body: unknown, bearer?: string) =>
  new Request(`http://localhost/api/auth/webauthn/register/${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    },
    body: JSON.stringify(body),
  });

const credential = (id = "new-credential") => ({ id, rawId: id, type: "public-key", response: { transports: ["internal"] } });

function claims(challengeToken: string) {
  return JSON.parse(Buffer.from(challengeToken.split(".")[1], "base64url").toString()) as {
    challenge: string;
    userId: string;
    newAccount: boolean;
  };
}

const passkeysOf = (id: string) => state.passkeys.filter((p) => p.userId === id).length;

describe("register/options", () => {
  test("an existing account's email without a session is refused", async () => {
    const res = await options(post("options", { email: "noor@example.test" }));
    expect(res.status).toBe(401);
    expect(jar.size).toBe(0);
  });

  test("an existing account's id without a session is refused", async () => {
    const res = await options(post("options", { email: "anything@example.test", userId: NOOR }));
    expect(res.status).toBe(401);
  });

  test("another account's id or email is refused for a signed-in account", async () => {
    const byId = await options(post("options", { email: "sami@example.test", userId: NOOR }, bearerFor(SAMI)));
    expect(byId.status).toBe(403);
    const byEmail = await options(post("options", { email: "noor@example.test" }, bearerFor(SAMI)));
    expect(byEmail.status).toBe(403);
    webSessionUser = SAMI;
    const fromCookie = await options(post("options", { email: "x@example.test", userId: NOOR }));
    expect(fromCookie.status).toBe(403);
  });

  test("the account's own phone session gets options for itself", async () => {
    const res = await options(post("options", { email: "noor@example.test", userId: NOOR }, bearerFor(NOOR)));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(claims(data.challengeToken)).toMatchObject({ userId: NOOR, newAccount: false });
    expect(data.excludeCredentials.map((c: { id: string }) => c.id)).toEqual(["noor-laptop"]);
  });

  test("the account's own web session gets options for itself", async () => {
    webSessionUser = NOOR;
    const res = await options(post("options", { email: "noor@example.test" }));
    expect(res.status).toBe(200);
    expect(jar.get("webauthn_registration")).toBeTruthy();
    expect(claims(jar.get("webauthn_registration")!).userId).toBe(NOOR);
  });

  test("an account waiting for approval has no session here", async () => {
    const res = await options(post("options", { email: "new@example.test" }, bearerFor(NEW_STAFF)));
    expect(res.status).toBe(401);
  });

  test("the signup registration token works for the new account while it has no passkey", async () => {
    const token = registrationTokenFor(NEW_STAFF);
    const res = await options(
      post("options", { email: "new@example.test", userId: NEW_STAFF, registrationToken: token }),
    );
    expect(res.status).toBe(200);
    expect(claims((await res.json()).challengeToken).userId).toBe(NEW_STAFF);

    const withPasskey = await options(
      post("options", { email: "noor@example.test", registrationToken: registrationTokenFor(NOOR) }),
    );
    expect(withPasskey.status).toBe(403);
  });

  test("a registration token for one account does not open another", async () => {
    const res = await options(
      post("options", { email: "sami@example.test", registrationToken: registrationTokenFor(NEW_STAFF) }),
    );
    expect(res.status).toBe(403);
  });

  test("an email without an account gets a temporary id", async () => {
    const res = await options(post("options", { email: "Fresh@Example.test" }));
    expect(res.status).toBe(200);
    const c = claims((await res.json()).challengeToken);
    expect(c.newAccount).toBe(true);
    expect([NOOR, SAMI, NEW_STAFF]).not.toContain(c.userId);
  });
});

describe("register/verify", () => {
  async function challengeFor(body: unknown, bearer?: string) {
    const res = await options(post("options", body, bearer));
    expect(res.status).toBe(200);
    return (await res.json()).challengeToken as string;
  }

  test("cookies naming an account without a signed challenge store nothing", async () => {
    jar.set("webauthn_challenge", "abc");
    jar.set("webauthn_user_id", NOOR);
    const res = await verify(post("verify", { credential: credential(), userId: NOOR }));
    expect(res.status).toBe(400);
    expect(passkeysOf(NOOR)).toBe(1);
  });

  test("a challenge for an existing account needs that account's session at verify too", async () => {
    const challengeToken = await challengeFor({ email: "noor@example.test" }, bearerFor(NOOR));
    const res = await verify(post("verify", { credential: credential(), challengeToken }));
    expect(res.status).toBe(401);
    const other = await verify(post("verify", { credential: credential(), challengeToken }, bearerFor(SAMI)));
    expect(other.status).toBe(403);
    expect(passkeysOf(NOOR)).toBe(1);
    expect(state.inserted).toHaveLength(0);
  });

  test("a body user id that differs from the challenge is refused", async () => {
    const challengeToken = await challengeFor({ email: "sami@example.test" }, bearerFor(SAMI));
    const res = await verify(
      post("verify", { credential: credential(), challengeToken, userId: NOOR }, bearerFor(SAMI)),
    );
    expect(res.status).toBe(403);
    expect(state.inserted).toHaveLength(0);
  });

  test("the account's own session stores the passkey on that account", async () => {
    const challengeToken = await challengeFor({ email: "sami@example.test" }, bearerFor(SAMI));
    const res = await verify(post("verify", { credential: credential("sami-phone"), challengeToken }, bearerFor(SAMI)));
    expect(res.status).toBe(200);
    expect(state.inserted).toEqual([
      expect.objectContaining({ table: "passkey_credentials", userId: SAMI, credentialId: "sami-phone" }),
    ]);
    expect(checkedChallenges).toEqual([claims(challengeToken).challenge]);
  });

  test("web: the signed cookie and the session cookie", async () => {
    webSessionUser = SAMI;
    await options(post("options", { email: "sami@example.test" }));
    const res = await verify(post("verify", { credential: credential("sami-mac") }));
    expect(res.status).toBe(200);
    expect(passkeysOf(SAMI)).toBe(1);
    expect(jar.has("webauthn_registration")).toBe(false);
  });

  test("the signup registration token adds one passkey to the new account", async () => {
    const registrationToken = registrationTokenFor(NEW_STAFF);
    const challengeToken = await challengeFor({ email: "new@example.test", userId: NEW_STAFF, registrationToken });
    const ok = await verify(post("verify", { credential: credential("first"), challengeToken, registrationToken }));
    expect(ok.status).toBe(200);
    expect(passkeysOf(NEW_STAFF)).toBe(1);

    // The same token again: the account has a passkey now
    const again = await options(post("options", { email: "new@example.test", registrationToken }));
    expect(again.status).toBe(403);
    const replay = await verify(post("verify", { credential: credential("second"), challengeToken, registrationToken }));
    expect(replay.status).toBe(403);
    expect(passkeysOf(NEW_STAFF)).toBe(1);
  });

  test("a challenge from the registration token still needs it at verify", async () => {
    const registrationToken = registrationTokenFor(NEW_STAFF);
    const challengeToken = await challengeFor({ email: "new@example.test", registrationToken });
    const res = await verify(post("verify", { credential: credential(), challengeToken }));
    expect(res.status).toBe(401);
    expect(passkeysOf(NEW_STAFF)).toBe(0);
  });

  test("an email without an account: credential returned, nothing stored", async () => {
    const challengeToken = await challengeFor({ email: "fresh@example.test" });
    const res = await verify(post("verify", { credential: credential("signup-device"), challengeToken }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.verified).toBe(true);
    expect(data.pendingCredential.credentialId).toBe("signup-device");
    expect(data.email).toBe("fresh@example.test");
    expect(state.inserted).toHaveLength(0);
  });
});

afterAll(() => stopTestSessions());
