// Staff profile routes: there is no route that lists every account
// (GET /api/user), and a profile read (GET /api/user/[id]) returns profile
// fields only, never reset codes, links, tokens or the password hash.
import { beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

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
    accountType: "Doctor",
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
  bearerFor = (id) => signSessionToken({ id, email: `${id}@example.test` }, 3);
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
      accountType: "Doctor",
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
