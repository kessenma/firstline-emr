// lib/anesthesia/ordersOfMissionRoute.test.ts
// The admin's medication orders route with the mission filter (phase DR6), read from its code:
// who is answered is decided where it was, before the filter is asked, and the filter is one
// more condition joined with and(). What the route answers, caller by caller, is in
// ordersOfMission.db.test.ts.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("the orders route with the mission filter", () => {
  test("the orders route: its check is the one it had, first, and the filter is joined to its condition with and()", () => {
    const route = readFileSync(join(import.meta.dir, "../../app/api/admin/GET/med-orders/route.ts"), "utf8");
    const body = route.slice(route.indexOf("export async function GET"));
    expect(body.indexOf("const session = await requireAdmin(request);")).toBeGreaterThan(-1);
    expect(body.indexOf("if (session instanceof NextResponse) return session;")).toBeGreaterThan(body.indexOf("const session = await requireAdmin(request);"));
    expect(body.indexOf("ordersOfMission(")).toBeGreaterThan(body.indexOf("if (session instanceof NextResponse) return session;"));
    expect(route).toContain("const inSpace = and(demoSpaceFilter(medOrders.demoSpace, session), ordersOfMission(searchParams));");
    // Both reads of the route (the count and the page) carry that one condition, and no other where().
    expect(route.match(/\.where\(inSpace\)/g)).toHaveLength(2);
    expect(route.match(/\.where\(/g)).toHaveLength(2);
    expect(route).not.toMatch(/(^|[^\w.])or\(/);
  });
});
