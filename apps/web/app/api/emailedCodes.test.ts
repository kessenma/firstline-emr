// The codes the server emails keep the format people know, whichever route makes them:
//
//   POST /api/admin/POST/send-password-reset-email     6 digits, 100000 to 999999
//   POST /api/auth/forgot-password/send-verification-code   6 characters, 0-9 and A-F
//   POST /api/admin/POST/create-user                   6 characters, 0-9 and A-F
//   POST /api/admin-signup/send-follow-up              the same, and a 32-character token
//
// No database and no mail service: "@/db" is a recorder and fetch is replaced.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  firstName: "Ada",
  lastName: "Admin",
  accountType: "Triage",
  isAdmin: true,
  doctorSpecialty: [],
};
const PERSON = {
  id: "aaaaaaaa-0000-4000-8000-0000000000b2",
  email: "pat@example.test",
  firstName: "Pat",
  lastName: "Person",
  accountType: "Triage",
  isAdminCreated: true,
  accountConfirmed: false,
};

const fake = routeDb({
  answer(table, params) {
    if (table !== "users") return [];
    // The "is this address taken" read of a new account finds nobody.
    if (params.includes("new@example.test")) return [];
    return [{ ...PERSON }];
  },
  answerWrite(w) {
    return w.table === "users" ? [{ ...PERSON }] : [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

const realConsole = { log: console.log, error: console.error, info: console.info };
const realFetch = globalThis.fetch;
const savedEnv = { key: process.env.RESEND_API_KEY, demo: process.env.DEMO_MODE };
let sent: { html: string }[] = [];

afterAll(() => {
  Object.assign(console, realConsole);
  globalThis.fetch = realFetch;
  process.env.RESEND_API_KEY = savedEnv.key;
  process.env.DEMO_MODE = savedEnv.demo;
  fake.handOver();
  dal.handOver();
});

beforeEach(() => {
  fake.reset();
  sent = [];
  console.log = () => {};
  console.error = () => {};
  console.info = () => {};
  process.env.RESEND_API_KEY = "re_test";
  process.env.DEMO_MODE = "";
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof init?.body === "string") sent.push(JSON.parse(init.body));
    return Response.json({ id: "recorded" });
  }) as typeof fetch;
});

let caller = 0;
async function post(path: string, body: unknown) {
  const { NextRequest } = await import("next/server");
  const mod = await import(`@/app${path}/route`);
  const req = new NextRequest(`http://localhost:3456${path}`, {
    method: "POST",
    body: JSON.stringify(body),
    // An address of its own per call, for the route that counts requests per address.
    headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${++caller}` },
  });
  const res: Response = await mod.POST(req);
  return res.status;
}

/** What the route stored on the person's row. */
const stored = (op: "insert" | "update") =>
  (fake.writes.find((w) => w.table === "users" && w.op === op)?.values ?? {}) as Record<string, unknown>;

const SIX_HEX = /^[0-9A-F]{6}$/;

describe("codes sent by email keep their format", () => {
  test("the admin's reset email: 6 digits, the first one never 0, and the same code in the email", async () => {
    for (let i = 0; i < 25; i++) {
      fake.reset();
      sent = [];
      expect(await post("/api/admin/POST/send-password-reset-email", { userId: PERSON.id })).toBe(200);
      const code = stored("update").verificationCode as string;
      expect(code).toMatch(/^[1-9][0-9]{5}$/);
      expect(sent).toHaveLength(1);
      expect(sent[0].html).toContain(`>${code}<`);
    }
  });

  test("a forgotten password: 6 characters of 0-9 and A-F", async () => {
    for (let i = 0; i < 25; i++) {
      fake.reset();
      expect(await post("/api/auth/forgot-password/send-verification-code", { email: PERSON.email })).toBe(200);
      expect(stored("update").tempPasswordResetCode as string).toMatch(SIX_HEX);
    }
  });

  test("a new account's setup code: 6 characters of 0-9 and A-F", async () => {
    expect(
      await post("/api/admin/POST/create-user", {
        accountType: "Triage",
        email: "new@example.test",
        firstName: "New",
        lastName: "Person",
        gender: "Female",
        languages: ["English"],
      }),
    ).toBe(201);
    expect(stored("insert").verificationCode as string).toMatch(SIX_HEX);
  });

  test("the setup email sent again: a new code of the same kind and a 32-character token", async () => {
    expect(await post("/api/admin-signup/send-follow-up", { userId: PERSON.id })).toBe(200);
    const row = stored("update");
    expect(row.verificationCode as string).toMatch(SIX_HEX);
    expect(row.confirmationToken as string).toMatch(/^[0-9a-f]{32}$/);
    expect(sent).toHaveLength(1);
    expect(sent[0].html).toContain(`>${row.verificationCode}<`);
  });
});
