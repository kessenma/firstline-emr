// GET /api/admin/GET/server-links with a stand-in database: admins only; the answer carries
// the analytics console's address (so the app no longer has a fixed one) and the Coolify
// links, and never the analytics passphrase (admin-parity M5a, D8).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
// Every session token names an open staff session (lib/sessions/).
import { stopTestSessions, testSessionId, testSessionStore } from "@/lib/testing/sessionTokens";
import { CLINICIAN } from "@firstline/shared/user";

process.env.JWT_SECRET = "test-jwt-secret-for-server-links-0123456789";

interface Row {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  authorized: boolean;
  tokenVersion: number;
  accountType: string;
  doctorSpecialty: string[];
  admin: { id: string } | null;
}

const ADMIN = "aaaaaaaa-1111-4111-8111-111111111111";
const DOCTOR = "bbbbbbbb-2222-4222-8222-222222222222";
const state: { users: Row[] } = { users: [] };

function idIn(where: unknown): string | undefined {
  const seen = new WeakSet<object>();
  let found: string | undefined;
  const walk = (v: unknown, d: number) => {
    if (found || d > 8 || v === null || v === undefined) return;
    if (typeof v === "string" && state.users.some((u) => u.id === v)) found = v;
    else if (typeof v === "object") {
      if (seen.has(v as object)) return;
      seen.add(v as object);
      if ("value" in (v as Record<string, unknown>)) walk((v as { value: unknown }).value, d + 1);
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
        const id = idIn(args.where);
        const row = state.users.find((u) => u.id === id);
        return row ? { ...row } : undefined;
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

let serverLinks: (req: Request) => Promise<Response>;
let tokenFor: (id: string) => string;

const ENV_NAMES = [
  "NEXT_PUBLIC_ANALYTICS_URL",
  "ANALYTICS_PASSPHRASE",
  "FIRSTLINE_COOLIFY_URL",
  "FIRSTLINE_COOLIFY_RESOURCE_PATH",
] as const;
const savedEnv: Record<string, string | undefined> = {};

beforeAll(async () => {
  for (const name of ENV_NAMES) savedEnv[name] = process.env[name];
  const { NextRequest } = await import("next/server");
  const route = await import("./route");
  serverLinks = (req) => route.GET(new NextRequest(req));
  const { signSessionToken } = await import("@/lib/sessionToken");
  tokenFor = (id) => {
    const u = state.users.find((x) => x.id === id)!;
    return signSessionToken({ id, email: u.email, sessionId: testSessionId(id, "phone") }, u.tokenVersion);
  };
});

beforeEach(() => {
  testSessionStore().rows.clear();
  for (const name of ENV_NAMES) delete process.env[name];
  const common = { authorized: true, tokenVersion: 0, accountType: CLINICIAN, doctorSpecialty: [] };
  state.users = [
    { ...common, id: ADMIN, email: "hala@example.test", firstName: "Hala", lastName: "Test", admin: { id: "adm-1" } },
    { ...common, id: DOCTOR, email: "omid@example.test", firstName: "Omid", lastName: "Test", admin: null },
  ];
});

afterEach(() => {
  for (const name of ENV_NAMES) {
    if (savedEnv[name] === undefined) delete process.env[name];
    else process.env[name] = savedEnv[name];
  }
});

const get = (bearer?: string) =>
  new Request("http://localhost/api/admin/GET/server-links", {
    headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
  });

describe("server links", () => {
  test("without a session: 401, no addresses", async () => {
    process.env.NEXT_PUBLIC_ANALYTICS_URL = "https://analytics.example.org/login";
    const res = await serverLinks(get());
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain("analytics.example.org");
  });

  test("a signed-in non-admin: 403, no addresses", async () => {
    process.env.NEXT_PUBLIC_ANALYTICS_URL = "https://analytics.example.org/login";
    const res = await serverLinks(get(tokenFor(DOCTOR)));
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain("analytics.example.org");
  });

  test("an admin gets the analytics address, never the passphrase", async () => {
    process.env.NEXT_PUBLIC_ANALYTICS_URL = "https://analytics.example.org/login";
    process.env.ANALYTICS_PASSPHRASE = "correct-horse-battery";
    const res = await serverLinks(get(tokenFor(ADMIN)));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(text).not.toContain("correct-horse-battery");
    expect(text.toLowerCase()).not.toContain("passphrase");
    expect(JSON.parse(text)).toEqual({
      coolify: null,
      analytics: { url: "https://analytics.example.org/login", https: true },
    });
  });

  test("no analytics address set: null, the Coolify links unchanged", async () => {
    process.env.FIRSTLINE_COOLIFY_URL = "https://coolify.example.org";
    const res = await serverLinks(get(tokenFor(ADMIN)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      coolify: {
        dashboard: "https://coolify.example.org",
        resource: null,
        environmentVariables: null,
        https: true,
      },
      analytics: null,
    });
  });

  test("an address that isn't a web address is not sent", async () => {
    process.env.NEXT_PUBLIC_ANALYTICS_URL = "javascript:alert(1)";
    const res = await serverLinks(get(tokenFor(ADMIN)));
    expect((await res.json()).analytics).toBeNull();
  });
});

afterAll(() => stopTestSessions());
