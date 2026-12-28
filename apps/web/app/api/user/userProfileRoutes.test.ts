// Staff profile routes: there is no route that lists every account
// (GET /api/user), and a profile read (GET /api/user/[id]) returns profile
// fields only, never reset codes, links, tokens or the password hash.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
// Every session token names an open staff session (lib/sessions/).
import { stopTestSessions, testSessionId } from "@/lib/testing/sessionTokens";
import { existsSync } from "node:fs";
import { join } from "node:path";
import jwt from "jsonwebtoken";
import { CLINICIAN } from "@firstline/shared/user";

process.env.JWT_SECRET = "test-jwt-secret-for-user-profile-route-0123456";
process.env.NEXTAUTH_SECRET = "test-nextauth-secret-for-user-profile-route";

const NOOR = "aaaaaaaa-1111-4111-8111-111111111111";
const ADMIN = "dddddddd-4444-4444-8444-444444444444";
const SAMI = "bbbbbbbb-2222-4222-8222-222222222222";

const SERVER_ONLY = {
  password: "$2a$10$hash",
  tempPasswordResetCode: "123456",
  tempCodeExpiry: new Date("2030-01-01"),
  adminResetPasswordLink: "https://example.test/reset/abc",
  adminResetLinkExpiry: new Date("2030-01-01"),
  passwordResetCount: 2,
  confirmationToken: "confirm-abc",
  confirmationTokenExpiry: new Date("2030-01-01"),
  verificationCode: "654321",
  verificationCodeExpiry: new Date("2030-01-01"),
  tokenSessionExpiry: new Date("2030-01-01"),
  tokenVersion: 3,
  webSessionVersion: 4,
  adminCreatedBy: { adminId: ADMIN, adminEmail: "admin@example.test", adminName: "A", createdAt: new Date() },
  twoFactorGraceDeadline: new Date("2030-01-01"),
};

function row(id: string, email: string, admin: { id: string } | null) {
  return {
    id,
    email,
    firstName: "First",
    lastName: "Last",
    accountType: CLINICIAN,
    doctorSpecialty: ["Cardiology"],
    languages: ["English"],
    countries: ["Jordan"],
    missions: [],
    gender: "Female",
    dob: new Date("1990-01-01"),
    image: null,
    medicalLicense: null,
    medicalLicenses: [],
    authorized: true,
    approvalDate: new Date("2026-01-01"),
    denialDate: null,
    isAdminCreated: false,
    accountConfirmed: true,
    adminCreatedDate: null,
    emailSentDate: null,
    twoFactorStatus: "active",
    lastLogin: null,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    admin,
    ...SERVER_ONLY,
  };
}

const state = { users: [] as ReturnType<typeof row>[] };

function idIn(where: unknown): string | undefined {
  const seen = new WeakSet<object>();
  let found: string | undefined;
  const walk = (v: unknown, d: number) => {
    if (found || d > 8 || v === null || v === undefined) return;
    if (typeof v === "string" && state.users.some((u) => u.id === v)) found = v;
    else if (typeof v === "object") {
      if (seen.has(v as object)) return;
      seen.add(v as object);
      for (const k of Object.keys(v as object)) walk((v as Record<string, unknown>)[k], d + 1);
    }
  };
  walk(where, 0);
  return found;
}

// Answers with the whole row, as a database would without a column list:
// the route itself must pick the fields.
const fakeDb = {
  query: {
    users: {
      findFirst: async (args: { where: unknown }) => {
        const found = state.users.find((u) => u.id === idIn(args.where));
        return found ? { ...found } : undefined;
      },
    },
  },
};

mock.module("@/db", () => ({ pool: {}, db: fakeDb }));
mock.module("@/db/connection", () => ({ pool: {}, db: fakeDb }));
mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
mock.module("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
mock.module("@/lib/auth", () => ({ authOptions: {} }));

let getProfile: (id: string, bearer?: string) => Promise<Response>;
let bearerFor: (id: string) => string;

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  const route = await import("./[id]/route");
  getProfile = (id, bearer) =>
    route.GET(
      new NextRequest(`http://localhost/api/user/${id}`, {
        headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
      }),
    );
  const { signSessionToken } = await import("@/lib/sessionToken");
  bearerFor = (id) => signSessionToken({ id, email: `${id}@example.test`, sessionId: testSessionId(id) }, 3);
});

beforeEach(() => {
  state.users = [
    row(NOOR, "noor@example.test", null),
    row(SAMI, "sami@example.test", null),
    row(ADMIN, "admin@example.test", { id: "admin-row" }),
  ];
});

describe("GET /api/user", () => {
  test("there is no route listing every account", () => {
    expect(existsSync(join(import.meta.dir, "route.ts"))).toBe(false);
  });
});

describe("GET /api/user/[id]", () => {
  test("the owner gets profile fields only", async () => {
    const res = await getProfile(NOOR, bearerFor(NOOR));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      id: NOOR,
      email: "noor@example.test",
      firstName: "First",
      lastName: "Last",
      accountType: CLINICIAN,
      doctorSpecialty: ["Cardiology"],
      languages: ["English"],
      countries: ["Jordan"],
      gender: "Female",
    });
    for (const key of [...Object.keys(SERVER_ONLY), "admin"]) {
      expect(body).not.toHaveProperty(key);
    }
  });

  test("an admin reading someone else's profile gets the same fields", async () => {
    const res = await getProfile(NOOR, bearerFor(ADMIN));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toBe(NOOR);
    for (const key of Object.keys(SERVER_ONLY)) {
      expect(body).not.toHaveProperty(key);
    }
  });

  test("another staff member is refused, and no session is 401", async () => {
    expect((await getProfile(NOOR, bearerFor(SAMI))).status).toBe(403);
    expect((await getProfile(NOOR)).status).toBe(401);
  });
});

describe("GET /api/user/[id]: a refused session says why (code)", () => {
  const refusal = async (res: Response) => {
    expect(res.status).toBe(401);
    return res.json();
  };
  const user = (id: string) => state.users.find((u) => u.id === id)!;

  test("no token, a made-up token or an expired one: SESSION_EXPIRED", async () => {
    expect(await refusal(await getProfile(NOOR))).toEqual({
      error: "Unauthorized",
      code: "SESSION_EXPIRED",
    });
    expect((await refusal(await getProfile(NOOR, "not-a-token"))).code).toBe("SESSION_EXPIRED");
    const expired = jwt.sign(
      { id: NOOR, email: "noor@example.test", purpose: "api_session", tv: 3 },
      process.env.JWT_SECRET as string,
      { algorithm: "HS256", expiresIn: -60 },
    );
    expect((await refusal(await getProfile(NOOR, expired))).code).toBe("SESSION_EXPIRED");
  });

  test("the token's account was deleted: ACCOUNT_REMOVED", async () => {
    const token = bearerFor(NOOR);
    state.users = state.users.filter((u) => u.id !== NOOR);
    expect(await refusal(await getProfile(NOOR, token))).toEqual({
      error: "Unauthorized",
      code: "ACCOUNT_REMOVED",
    });
  });

  test("the account is no longer approved (pending or denied): ACCOUNT_NOT_APPROVED", async () => {
    const token = bearerFor(NOOR);
    (user(NOOR) as { authorized: boolean | null }).authorized = false;
    expect((await refusal(await getProfile(NOOR, token))).code).toBe("ACCOUNT_NOT_APPROVED");
    (user(NOOR) as { authorized: boolean | null }).authorized = null;
    expect((await refusal(await getProfile(NOOR, token))).code).toBe("ACCOUNT_NOT_APPROVED");
  });

  test("the token version was raised (password change, sign out everywhere): SIGNED_OUT_ELSEWHERE", async () => {
    const token = bearerFor(NOOR);
    user(NOOR).tokenVersion = 4;
    expect((await refusal(await getProfile(NOOR, token))).code).toBe("SIGNED_OUT_ELSEWHERE");
  });

  test("the code describes the token's own account, never the one in the address", async () => {
    // Sami's stale token asking about Noor, whose account is gone: Sami's reason.
    const samiToken = bearerFor(SAMI);
    user(SAMI).tokenVersion = 4;
    state.users = state.users.filter((u) => u.id !== NOOR);
    expect((await refusal(await getProfile(NOOR, samiToken))).code).toBe("SIGNED_OUT_ELSEWHERE");
    // Without a usable token nothing is said about the account in the address.
    expect((await refusal(await getProfile(NOOR))).code).toBe("SESSION_EXPIRED");
    // A good session asking about a removed account is not a session problem.
    expect((await getProfile(NOOR, bearerFor(ADMIN))).status).toBe(404);
  });
});

afterAll(() => stopTestSessions());
