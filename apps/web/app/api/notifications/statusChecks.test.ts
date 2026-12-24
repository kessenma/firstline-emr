// The service status routes (push server, push gateway, push statistics, translation
// service) forward to the organization's own services and answer with their state, so they
// answer admins only, like the other server administration routes. No database: "@/lib/dal"
// is a stand-in with a session set per test (handed back to the real module once this file
// is done), and the services are a fake fetch.

import { afterAll, afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { CLINICIAN } from "@firstline/shared/user";

let session: unknown = null;
const dal = dalStandIn(() => session);
mock.module("@/lib/dal", () => dal.module);

const realFetch = globalThis.fetch;
const realConsole = { log: console.log, error: console.error };
const serviceCalls: string[] = [];

beforeAll(() => {
  globalThis.fetch = (async (url: string | URL) => {
    serviceCalls.push(String(url));
    return new Response(JSON.stringify({ status: "healthy" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  console.log = () => {};
  console.error = () => {};
});

afterEach(() => {
  session = null;
  serviceCalls.length = 0;
});

afterAll(() => {
  globalThis.fetch = realFetch;
  console.log = realConsole.log;
  console.error = realConsole.error;
  dal.handOver();
});

const staff = { isAuth: true, userId: "u1", accountType: CLINICIAN, isAdmin: false };
const admin = { ...staff, isAdmin: true };

const routes = [
  { path: "/api/notifications/health", load: () => import("@/app/api/notifications/health/route") },
  { path: "/api/notifications/gorush-health", load: () => import("@/app/api/notifications/gorush-health/route") },
  { path: "/api/notifications/stats", load: () => import("@/app/api/notifications/stats/route") },
  { path: "/api/translation/health", load: () => import("@/app/api/translation/health/route") },
];

for (const route of routes) {
  describe(`GET ${route.path}`, () => {
    const get = async () => (await route.load()).GET(new Request(`http://localhost${route.path}`));

    test("refuses a request without a session and calls nothing", async () => {
      expect((await get()).status).toBe(401);
      expect(serviceCalls).toEqual([]);
    });

    test("refuses staff who are not admins and calls nothing", async () => {
      session = staff;
      expect((await get()).status).toBe(403);
      expect(serviceCalls).toEqual([]);
    });

    test("answers an admin", async () => {
      session = admin;
      expect((await get()).status).toBe(200);
      expect(serviceCalls.length).toBe(1);
    });
  });
}
