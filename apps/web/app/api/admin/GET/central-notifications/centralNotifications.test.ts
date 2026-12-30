// Central notifications: the Category filter offers only values of the notifications
// table's own type list, and the route answers a value outside that list with 400 (not a
// database error and a 500).
//
//   GET /api/admin/GET/central-notifications?type=…
import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as schemaModule from "@/db/schema";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";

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

const fake = routeDb({
  answer(table) {
    if (table === "notifications") return [{ value: 0 }];
    return [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

const realConsole = { log: console.log, error: console.error };
beforeEach(() => {
  fake.reset();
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
  const mod = await import("@/app/api/admin/GET/central-notifications/route");
  const res: Response = await mod.GET(
    new NextRequest(`http://localhost:3456/api/admin/GET/central-notifications?${query}`),
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const TYPES = schemaModule.notifications.type.enumValues;

describe("central-notifications type filter", () => {
  test.each(["announcement", "reminder", "nonsense"])("type=%s is a 400 that names the field", async (type) => {
    const { status, body } = await get(`type=${type}`);
    expect(status).toBe(400);
    expect(body.field).toBe("type");
    expect(fake.reads).toEqual([]);
  });

  test("a type of the list reaches the query", async () => {
    const { status } = await get("type=alert");
    expect(status).toBe(200);
    expect(fake.reads.some((r) => r.table === "notifications" && r.params.includes("alert"))).toBe(true);
  });

  test("all, or no type, filters nothing", async () => {
    expect((await get("type=all")).status).toBe(200);
    expect((await get("")).status).toBe(200);
  });
});

describe("the Category filter on the screen", () => {
  test("offers only all and values of the notifications type list", async () => {
    const { CENTRAL_NOTIFICATION_CATEGORIES } = await import(
      "@/components/adminDashboard/sections/notifications/centralNotificationCategories"
    );
    for (const c of CENTRAL_NOTIFICATION_CATEGORIES) {
      expect(c.value === "all" || TYPES.includes(c.value as never)).toBe(true);
    }
  });

  test("the view names no value outside the list (announcement and reminder are admin notices)", () => {
    const source = readFileSync(
      join(import.meta.dir, "../../../../../components/adminDashboard/sections/notifications/CentralNotificationsView.tsx"),
      "utf8",
    );
    expect(source).not.toContain('value="announcement"');
    expect(source).not.toContain('value="reminder"');
  });
});
