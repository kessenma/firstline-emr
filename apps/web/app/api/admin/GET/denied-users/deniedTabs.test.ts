// GET /api/admin/GET/denied-users: the account-type tabs. `kind` narrows the page to one tab,
// `counts` holds every tab's total whichever tab is open, and the page count follows the tab.
//
// No database: "@/db" is a recorder (lib/testing/routeDb.ts). Each request reads users twice:
// first the counts per account type, then the page. The page read answers as the database
// would for the stored word bound in its filter.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { join } from "node:path";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  accountType: TRIAGE,
  isAdmin: true,
};
let session: unknown = ADMIN;

const DENIED = [
  { id: "aaaaaaaa-0000-4000-8000-0000000000b1", firstName: "Cleo", accountType: CLINICIAN },
  { id: "aaaaaaaa-0000-4000-8000-0000000000b2", firstName: "Tam", accountType: TRIAGE },
  { id: "aaaaaaaa-0000-4000-8000-0000000000b3", firstName: "Tess", accountType: TRIAGE },
];

const fake = routeDb({
  answer(table, params) {
    if (table !== "users") return [];
    const usersReads = fake.reads.filter((r) => r.table === "users").length;
    if (usersReads % 2 === 1) {
      // Counts per account type, as GROUP BY answers (counts as text, as node-postgres does).
      const byType = new Map<string, number>();
      for (const p of DENIED) byType.set(p.accountType, (byType.get(p.accountType) ?? 0) + 1);
      return [...byType].map(([accountType, n]) => ({ accountType, count: String(n) }));
    }
    const word = params.find((p) => p === CLINICIAN || p === TRIAGE);
    return DENIED.filter((p) => !word || p.accountType === word);
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => session);
mock.module("@/lib/dal", () => dal.module);

const realConsole = { log: console.log, error: console.error };
beforeEach(() => {
  fake.reset();
  session = ADMIN;
  console.log = () => {};
  console.error = () => {};
});
afterAll(() => {
  Object.assign(console, realConsole);
  fake.handOver();
  dal.handOver();
});

async function get(query: string) {
  const { NextRequest } = await import("next/server");
  const mod = await import(`${join(import.meta.dir, "route.ts")}?deniedTabs`);
  const res: Response = await mod.GET(new NextRequest(`http://localhost:3456/api/admin/GET/denied-users?${query}`));
  return {
    status: res.status,
    body: (await res.json()) as {
      users: { firstName: string }[];
      totalPages: number;
      counts: { all: number; clinicians: number; triage: number };
    },
  };
}

describe("GET /api/admin/GET/denied-users with account-type tabs", () => {
  test("All: every denied account, and every tab's count", async () => {
    const { status, body } = await get("page=1&limit=2");
    expect(status).toBe(200);
    expect(body.users.map((u) => u.firstName)).toEqual(["Cleo", "Tam", "Tess"]);
    expect(body.counts).toEqual({ all: 3, clinicians: 1, triage: 2 });
    expect(body.totalPages).toBe(2);
  });

  test("triage: the page asks for the triage word, the counts stay whole", async () => {
    const { body } = await get("page=1&limit=2&kind=triage");
    expect(body.users.map((u) => u.firstName)).toEqual(["Tam", "Tess"]);
    expect(body.counts).toEqual({ all: 3, clinicians: 1, triage: 2 });
    expect(body.totalPages).toBe(1);
    const [countRead, pageRead] = fake.reads.filter((r) => r.table === "users");
    expect(countRead.params).not.toContain(TRIAGE);
    expect(pageRead.params).toContain(TRIAGE);
  });

  test("clinicians: the clinician word", async () => {
    const { body } = await get("kind=clinicians");
    expect(body.users.map((u) => u.firstName)).toEqual(["Cleo"]);
    expect(fake.reads.filter((r) => r.table === "users")[1].params).toContain(CLINICIAN);
  });

  test("an unknown kind is All and binds no account word", async () => {
    const { body } = await get("kind=nurses");
    expect(body.users).toHaveLength(3);
    const pageRead = fake.reads.filter((r) => r.table === "users")[1];
    expect(pageRead.params).not.toContain(TRIAGE);
    expect(pageRead.params).not.toContain(CLINICIAN);
  });

  test("still for admins only", async () => {
    const { NextResponse } = await import("next/server");
    session = NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const { status } = await get("kind=triage");
    expect(status).toBe(403);
    expect(fake.reads).toHaveLength(0);
  });
});
