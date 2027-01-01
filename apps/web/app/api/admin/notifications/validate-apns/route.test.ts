// apps/web/app/api/admin/notifications/validate-apns/route.test.ts
// The iPhone app's "can this server send push?" check asks the push gateway now (plan Phase 4):
// admins only, push off says so without a request, and the gateway's answers become errors.
// No database: "@/lib/dal" is a stand-in, the stored push settings are none, fetch is fake.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { NextRequest } from "next/server";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { CLINICIAN } from "@firstline/shared/user";
import { setStoredPushConfigLoaderForTests } from "@/lib/push/config";
import { resetGatewayCheckForTests } from "@/lib/push/status";

let session: unknown = null;
const dal = dalStandIn(() => session);
mock.module("@/lib/dal", () => dal.module);

const ENV = ["PUSH_GATEWAY_ENABLED", "PUSH_GATEWAY_KEY", "PUSH_GATEWAY_URL"] as const;
let saved: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;
let calls: string[] = [];
let whoamiStatus = 200;
let appleKey = true;

const staff = { isAuth: true, userId: "u1", accountType: CLINICIAN, isAdmin: false };
const admin = { ...staff, isAdmin: true };

beforeAll(() => {
  globalThis.fetch = (async (url: string | URL) => {
    calls.push(String(url));
    if (String(url).endsWith("/v1/whoami")) return Response.json({}, { status: whoamiStatus });
    return Response.json({ status: "ok", apple_key: appleKey });
  }) as typeof fetch;
});

beforeEach(() => {
  saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
  for (const k of ENV) process.env[k] = "";
  setStoredPushConfigLoaderForTests(async () => null);
  resetGatewayCheckForTests();
  calls = [];
  whoamiStatus = 200;
  appleKey = true;
});

afterEach(() => {
  session = null;
  setStoredPushConfigLoaderForTests(null);
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

afterAll(() => {
  globalThis.fetch = realFetch;
  dal.handOver();
});

const get = async () => {
  const { GET } = await import("./route");
  const res = await GET(new NextRequest("http://localhost/api/admin/notifications/validate-apns"));
  return { status: res.status, body: (await res.json()) as Record<string, any> };
};

const pushOn = () => {
  process.env.PUSH_GATEWAY_ENABLED = "true";
  process.env.PUSH_GATEWAY_KEY = "k-test";
  process.env.PUSH_GATEWAY_URL = "http://gw.test";
};

describe("GET /api/admin/notifications/validate-apns", () => {
  test("refuses no session (401) and staff who aren't admins (403), and asks nothing", async () => {
    expect((await get()).status).toBe(401);
    session = staff;
    expect((await get()).status).toBe(403);
    expect(calls).toEqual([]);
  });

  test("push off: unhealthy, says where to turn it on, no request", async () => {
    session = admin;
    const { status, body } = await get();
    expect(status).toBe(200);
    expect(body.status).toBe("unhealthy");
    expect(body.diagnostics.errors).toEqual(["iPhone push is off. Turn it on under Notifications → iPhone Push."]);
    expect(body.summary.can_send_notifications).toBe(false);
    expect(calls).toEqual([]);
  });

  test("switched on without a key: unhealthy, no request", async () => {
    session = admin;
    process.env.PUSH_GATEWAY_ENABLED = "true";
    const { body } = await get();
    expect(body.status).toBe("unhealthy");
    expect(body.diagnostics.errors[0]).toContain("no push gateway key");
    expect(calls).toEqual([]);
  });

  test("on, key taken, Apple key there: healthy", async () => {
    session = admin;
    pushOn();
    const { body } = await get();
    expect(body.status).toBe("healthy");
    expect(body.push_gateway).toMatchObject({ enabled: true, has_key: true, key_accepted: true, apple_key: true });
    expect(body.diagnostics).toEqual({ errors: [], warnings: [] });
    expect(calls.sort()).toEqual(["http://gw.test/health", "http://gw.test/v1/whoami"]);
  });

  test("on, key refused or no Apple key: unhealthy with the reason", async () => {
    session = admin;
    pushOn();
    whoamiStatus = 401;
    expect((await get()).body.diagnostics.errors).toEqual(["The push gateway refused this server's key."]);
    whoamiStatus = 200;
    appleKey = false;
    expect((await get()).body.diagnostics.errors).toEqual(["The push gateway has no Apple key."]);
  });

  test("the answer never carries the key", async () => {
    session = admin;
    pushOn();
    const { body } = await get();
    expect(JSON.stringify(body)).not.toContain("k-test");
  });
});
