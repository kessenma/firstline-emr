// What the admin's account routes answer about a person: named fields only.
//
//   GET, POST /api/admin/management
//   POST      /api/admin/POST/create-user
//   POST      /api/admin-signup/send-follow-up
//
// The stand-in database hands every read and write a WHOLE row of the accounts
// table and of the admins table, each column holding a marker made from its own
// name. An answer that carried a password, code, secret, token or link column
// would carry that column's marker; a new column of either table is covered the
// day it is added, because the rows are built from the tables themselves.
//
// No database and no mail service: "@/db" is a recorder and fetch is replaced.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { getTableColumns } from "drizzle-orm";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb, type RecordedWrite } from "@/lib/testing/routeDb";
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
const PERSON_ID = "aaaaaaaa-0000-4000-8000-0000000000b2";

/** Columns that must never be in an answer of these routes. */
const HELD_BACK = /password|code|secret|token|link/i;
const marker = (table: string, column: string) => `held:${table}.${column}`;

function wholeRow(table: "users" | "admins"): Record<string, unknown> {
  const columns = getTableColumns(table === "users" ? schemaModule.users : schemaModule.admins);
  return Object.fromEntries(Object.keys(columns).map((c) => [c, marker(table, c)]));
}

const heldBackColumns = Object.keys(getTableColumns(schemaModule.users)).filter((c) => HELD_BACK.test(c));

/** A person's whole row, as an invited account that has not confirmed yet. */
function person(): Record<string, unknown> {
  return {
    ...wholeRow("users"),
    id: PERSON_ID,
    accountType: "Triage",
    isAdminCreated: true,
    accountConfirmed: false,
  };
}

/**
 * A row of the admin list with everything a careless reader could pass on: the
 * named fields, plus both whole rows flat and nested.
 */
function adminListRow(): Record<string, unknown> {
  return {
    ...wholeRow("users"),
    ...wholeRow("admins"),
    user: wholeRow("users"),
    admin: wholeRow("admins"),
    personId: PERSON_ID,
    personFirstName: "Pat",
    personLastName: "Person",
    personEmail: "pat@example.test",
    personAccountType: "Triage",
    personSpecialties: [],
  };
}

let knownEmails: string[] = [];

const fake = routeDb({
  answer(table, params) {
    if (table === "admins") return params.length === 0 ? [adminListRow()] : [];
    if (table === "users") {
      // The "is this address taken" read of a new account finds nobody.
      const byEmail = params.find((p) => typeof p === "string" && p.includes("@"));
      if (byEmail && !knownEmails.includes(byEmail as string)) return [];
      return [person()];
    }
    return [];
  },
  answerWrite(w: RecordedWrite) {
    if (w.table === "users" && w.op === "insert") return [person()];
    if (w.table === "admins" && w.op === "insert") return [{ ...wholeRow("users"), ...wholeRow("admins") }];
    return [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

const realConsole = { log: console.log, error: console.error, info: console.info };
const realFetch = globalThis.fetch;
const savedEnv = { key: process.env.RESEND_API_KEY, demo: process.env.DEMO_MODE };
let sent: { to: string[]; html: string }[] = [];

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
  knownEmails = [];
  sent = [];
  console.log = () => {};
  console.error = () => {};
  console.info = () => {};
  // The mail library calls fetch: record the email, send nothing.
  process.env.RESEND_API_KEY = "re_test";
  process.env.DEMO_MODE = "";
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof init?.body === "string") sent.push(JSON.parse(init.body));
    return Response.json({ id: "recorded" });
  }) as typeof fetch;
});

async function call(path: string, method: "GET" | "POST", body?: unknown) {
  const { NextRequest } = await import("next/server");
  const mod = await import(`@/app${path}/route`);
  const req = new NextRequest(`http://localhost:3456${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
  });
  const res: Response = await mod[method](req);
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) as any };
}

/** Every key of a JSON value, at any depth. */
function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => [k, ...keysOf(v)]);
  }
  return [];
}

function expectNothingHeldBack(answer: { text: string; body: unknown }) {
  expect(keysOf(answer.body).filter((k) => HELD_BACK.test(k))).toEqual([]);
  for (const column of heldBackColumns) {
    expect(answer.text).not.toContain(marker("users", column));
  }
}

describe("what the admin's account routes answer about a person", () => {
  test("the accounts table has columns to hold back, the password among them", () => {
    expect(heldBackColumns).toContain("password");
    expect(heldBackColumns.length).toBeGreaterThan(5);
  });

  test("the admin list names its fields: the admin record, and of the person name, address, kind and specialties", async () => {
    const r = await call("/api/admin/management", "GET");
    expect(r.status).toBe(200);
    expect(r.body.admins).toHaveLength(1);
    const [entry] = r.body.admins;
    expect(Object.keys(entry).sort()).toEqual(
      ["adminStartDate", "createdAt", "email", "firstName", "id", "lastName", "user", "userId"].sort(),
    );
    expect(entry.user).toEqual({
      id: PERSON_ID,
      firstName: "Pat",
      lastName: "Person",
      email: "pat@example.test",
      accountType: "Triage",
      doctorSpecialty: [],
    });
    expectNothingHeldBack(r);
    // Nothing else of the person's row either: the only markers are the admin record's own.
    expect(r.text).not.toContain("held:users.");
  });

  test("adding an admin answers the new admin record's named fields", async () => {
    const r = await call("/api/admin/management", "POST", { userId: PERSON_ID });
    expect(r.status).toBe(200);
    expect(Object.keys(r.body.admin).sort()).toEqual(
      ["adminStartDate", "createdAt", "email", "firstName", "id", "lastName", "userId"].sort(),
    );
    expectNothingHeldBack(r);
    expect(r.text).not.toContain("held:users.");
  });

  test("making an account answers its id, not the setup code that was stored", async () => {
    const r = await call("/api/admin/POST/create-user", "POST", {
      accountType: "Triage",
      email: "new@example.test",
      firstName: "New",
      lastName: "Person",
      gender: "Female",
      languages: ["English"],
    });
    expect(r.status).toBe(201);
    expect(r.body.userId).toBe(PERSON_ID);
    expectNothingHeldBack(r);
    const stored = fake.writes.find((w) => w.table === "users" && w.op === "insert")?.values as Record<string, unknown>;
    expect(typeof stored.verificationCode).toBe("string");
    expect(r.text).not.toContain(stored.verificationCode as string);
  });

  test("sending the setup email answers neither the code nor the token it stored and sent", async () => {
    knownEmails = ["anyone@example.test"];
    const r = await call("/api/admin-signup/send-follow-up", "POST", { userId: PERSON_ID });
    expect(r.status).toBe(200);
    expectNothingHeldBack(r);
    const stored = fake.writes.find((w) => w.table === "users" && w.op === "update")?.values as Record<string, unknown>;
    expect(typeof stored.verificationCode).toBe("string");
    expect(typeof stored.confirmationToken).toBe("string");
    expect(r.text).not.toContain(stored.verificationCode as string);
    expect(r.text).not.toContain(stored.confirmationToken as string);
    // The code still reaches the person, by email.
    expect(sent).toHaveLength(1);
    expect(sent[0].html).toContain(stored.verificationCode as string);
  });
});
