// GET /api/user-profile-logs/[userId]: a person reads their own profile log, an admin anyone's,
// a page at a time (`limit` + `cursor` → `{ logs, nextCursor }`).
//
// No database: "@/db" is a recording stand-in (lib/testing/routeDb.ts).

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { PROFILE_LOG_MAX_LIMIT, parseLogPage, profileLogPath } from "@firstline/shared/user";
import { CLINICIAN } from "@firstline/shared/user";

const ME = "aaaaaaaa-0000-4000-8000-000000000101";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000102";
const ADMIN_ID = "aaaaaaaa-0000-4000-8000-000000000103";
const session = (userId: string, isAdmin = false) => ({ isAuth: true, userId, email: "x@example.test", accountType: CLINICIAN, isAdmin, doctorSpecialty: [] });

let current: unknown = session(ME);
let stored = 0; // entries the fake answers (it ignores the limit; the route asks for limit + 1)

const entry = (i: number) => ({
  id: `cccccccc-0000-4000-8000-${String(i).padStart(12, "0")}`,
  userId: ME,
  changedBy: ADMIN_ID,
  changedAt: new Date(Date.UTC(2026, 11, 20, 12, 0, 0) - i * 60_000),
  changes: [{ field: "accountType", oldValue: "Triage", newValue: CLINICIAN }],
  isAdminAction: true,
  createdAt: new Date(),
  changedByFirstName: "Ada",
  changedByLastName: "Admin",
});

const fake = routeDb({
  answer(table) {
    if (table === "user_profile_logs") {
      const all = Array.from({ length: stored }, (_, i) => entry(i));
      return all;
    }
    return [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

afterAll(() => {
  fake.handOver();
  dal.handOver();
});
beforeEach(() => {
  fake.reset();
  current = session(ME);
  stored = 3;
});

async function get(path: string): Promise<Response> {
  const mod = await import("./route");
  const { NextRequest } = await import("next/server");
  const url = new URL(`http://localhost/api${path}`);
  const userId = url.pathname.split("/").pop()!;
  return mod.GET(new NextRequest(url), { params: Promise.resolve({ userId }) });
}

describe("who reads a profile log", () => {
  test("the person reads their own", async () => {
    const res = await get(profileLogPath(ME));
    expect(res.status).toBe(200);
    const page = parseLogPage(await res.json());
    expect(page.logs).toHaveLength(3);
    expect(page.logs[0]).toMatchObject({ changedByName: "Ada Admin" });
    expect(page.logs[0]).not.toHaveProperty("changedByFirstName");
    expect(page.nextCursor).toBeNull();
  });

  test("not someone else's", async () => {
    const res = await get(profileLogPath(OTHER));
    expect(res.status).toBe(403);
    expect(fake.reads).toEqual([]);
  });

  test("an admin reads anyone's", async () => {
    current = session(ADMIN_ID, true);
    expect((await get(profileLogPath(OTHER))).status).toBe(200);
  });

  test("signed out: 401", async () => {
    current = null;
    expect((await get(profileLogPath(ME))).status).toBe(401);
  });
});

describe("pages", () => {
  test("a full page names the next cursor (the last entry shown)", async () => {
    stored = 3;
    const res = await get(profileLogPath(ME, null, 2));
    const page = parseLogPage(await res.json());
    expect(page.logs.map((l) => l.id)).toEqual([entry(0).id, entry(1).id]);
    expect(page.nextCursor).toBe(entry(1).id);
  });

  test("the cursor filters after that entry, for this person only", async () => {
    const cursor = entry(1).id;
    await get(profileLogPath(ME, cursor, 2));
    const read = fake.reads.find((r) => r.table === "user_profile_logs")!;
    expect(read.params).toContain(cursor);
    expect(read.params.filter((p) => p === ME).length).toBeGreaterThanOrEqual(2);
  });

  test("a cursor that isn't an entry id is refused", async () => {
    expect((await get(`/user-profile-logs/${ME}?cursor=1%3D1`)).status).toBe(400);
  });

  test("limits are kept between 1 and the maximum", async () => {
    stored = PROFILE_LOG_MAX_LIMIT + 5;
    const page = parseLogPage(await (await get(`/user-profile-logs/${ME}?limit=100000`)).json());
    expect(page.logs).toHaveLength(PROFILE_LOG_MAX_LIMIT);
  });

  test("older clients' ?page= still answer with pagination", async () => {
    const body = await (await get(`/user-profile-logs/${ME}?page=1&limit=10`)).json();
    expect(body.pagination).toMatchObject({ page: 1, limit: 10 });
    expect(Array.isArray(body.logs)).toBe(true);
  });
});
