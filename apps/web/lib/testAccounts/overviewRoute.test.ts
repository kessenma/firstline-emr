// apps/web/lib/testAccounts/overviewRoute.test.ts
//
// The Testing section's overview as JSON, for the phone's admin (dashboard.ts
// dashboardOverviewRoute, app/api/admin/test-accounts/overview): the order of its checks, what
// it answers, and the route file. Without a database; the overview itself is overview.ts's.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TestAccountSetView, TestAccountsOverviewResponse } from "@firstline/shared/test-accounts";
import { demoDecision } from "@/lib/demo/policy";
import { dashboardOtherMethod, dashboardOverviewRoute, type OverviewDeps } from "./dashboard";
import { statusOf } from "./overview";
import { TEST_ACCOUNTS_ADMIN_OVERVIEW_PATH, isTestAccountsPath, noRoutePathFor } from "./paths";

const WEB = join(import.meta.dir, "..", "..");
const OWN = "https://test.emr.example.org";
const NOW = new Date("2026-12-14T12:00:00.000Z");
const ADMIN = { userId: "11111111-1111-4111-8111-111111111111", isAdmin: true };

const set: TestAccountSetView = {
  label: "run-1",
  expiresAt: "2026-12-14T14:00:00.000Z",
  kept: false,
  expired: false,
  createdAt: "2026-12-14T11:00:00.000Z",
  createdBy: "Amira Haddad",
  createdByKey: "rig",
  mine: true,
  lastUsedAt: null,
  accounts: [
    {
      id: "a1",
      email: "run-1.clinician1@testaccount.invalid",
      firstName: "Test",
      lastName: "Clinician 1",
      kind: "clinician",
      admin: false,
      state: "approved",
      specialties: [],
      lastUsedAt: null,
    },
  ],
  patientCount: 2,
};
const status = statusOf([set], NOW, 0, { server: OWN, address: OWN });

const get = (headers: Record<string, string> = {}) =>
  new Request(`${OWN}${TEST_ACCOUNTS_ADMIN_OVERVIEW_PATH}`, { headers: { authorization: "Bearer t", ...headers } });

function deps(over: Partial<OverviewDeps> & { asked?: string[] } = {}): Partial<OverviewDeps> & Pick<OverviewDeps, "admin"> {
  const asked = over.asked ?? [];
  return {
    on: () => true,
    noRoute: async () => new Response("not found page", { status: 404 }),
    admin: async () => ({ userId: ADMIN.userId }),
    now: () => NOW,
    viewerIsTestAccount: async () => (asked.push("viewer"), false),
    overview: async (userId, now) => (asked.push(`overview ${userId} ${now.toISOString()}`), { sets: [set], status }),
    ...over,
  };
}

const refusal = (status: number) => Response.json({ error: "x" }, { status });

describe("the Testing overview for the phone", () => {
  test("off: as an address without a route, before the admin rule is asked", async () => {
    let asks = 0;
    const asked: string[] = [];
    const off = deps({ asked, on: () => false, admin: async () => (asks++, { userId: ADMIN.userId }) });
    for (const answer of [await dashboardOverviewRoute(get(), off), await dashboardOtherMethod(get(), off, "GET")]) {
      expect(answer.status).toBe(404);
      expect(await answer.text()).toBe("not found page");
    }
    expect(asks).toBe(0);
    expect(asked).toEqual([]);
  });

  test("on: the admin rule's refusal (401 signed out, 403 not an admin) is sent back, nothing read", async () => {
    const asked: string[] = [];
    expect((await dashboardOverviewRoute(get(), deps({ asked, admin: async () => refusal(401) }))).status).toBe(401);
    expect((await dashboardOverviewRoute(get(), deps({ asked, admin: async () => refusal(403) }))).status).toBe(403);
    expect(asked).toEqual([]);
  });

  test("an admin: the sets and the status the section shows, never cached, no password", async () => {
    const asked: string[] = [];
    const answer = await dashboardOverviewRoute(get(), deps({ asked }));
    expect(answer.status).toBe(200);
    expect(answer.headers.get("cache-control")).toContain("no-store");
    const text = await answer.text();
    const body = JSON.parse(text) as TestAccountsOverviewResponse;
    expect(body).toEqual({ sets: [set], status, viewerIsTestAccount: false });
    expect(text).not.toMatch(/password/i);
    expect(asked).toEqual(["viewer", `overview ${ADMIN.userId} ${NOW.toISOString()}`]);
  });

  test("a test account asking: the counts and warnings, no sets, as the section shows it", async () => {
    const answer = await dashboardOverviewRoute(get(), deps({ viewerIsTestAccount: async () => true }));
    const body = (await answer.json()) as TestAccountsOverviewResponse;
    expect(body.viewerIsTestAccount).toBe(true);
    expect(body.sets).toEqual([]);
    expect(body.status).toEqual(status);
  });

  test("another method: 405, naming GET", async () => {
    const answer = await dashboardOtherMethod(new Request(`${OWN}${TEST_ACCOUNTS_ADMIN_OVERVIEW_PATH}`, { method: "POST" }), deps(), "GET");
    expect(answer.status).toBe(405);
    expect(answer.headers.get("allow")).toBe("GET");
  });

  test("the route file declares every method and reads through the handler", () => {
    const text = readFileSync(join(WEB, "app", "api", "admin", "test-accounts", "overview", "route.ts"), "utf8");
    for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      expect(`${method}: ${new RegExp(`export function ${method}\\b`).test(text)}`).toBe(`${method}: true`);
    }
    expect(text).toContain("dashboardOverviewRoute(request, { admin: () => requireAdmin(request) })");
    expect(text).not.toContain('"use client"');
  });

  test("its address is a test-account address, and a demo treats it like one without a route", () => {
    expect(TEST_ACCOUNTS_ADMIN_OVERVIEW_PATH).toBe("/api/admin/test-accounts/overview");
    expect(isTestAccountsPath(TEST_ACCOUNTS_ADMIN_OVERVIEW_PATH)).toBe(true);
    expect(noRoutePathFor(TEST_ACCOUNTS_ADMIN_OVERVIEW_PATH)).toBe("/api/admin/no-such-route/overview");
    for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      const asked = demoDecision(method, TEST_ACCOUNTS_ADMIN_OVERVIEW_PATH);
      expect(`${method}: ${asked}`).toBe(`${method}: ${demoDecision(method, noRoutePathFor(TEST_ACCOUNTS_ADMIN_OVERVIEW_PATH))}`);
      expect(`${method}: ${asked}`).toBe(`${method}: ${demoDecision(method, "/api/admin/some-other-unknown/x")}`);
    }
  });
});
