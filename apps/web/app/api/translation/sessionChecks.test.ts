// The translation routes forward to the organization's translation service with the
// server's own key, so they answer staff only: /api/translate a signed-in staff member,
// the cache routes an admin. No database: "@/lib/dal" is a stand-in with a session set per
// test (handed back to the real module once this file is done), and the translation
// service is a fake fetch.

import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { CLINICIAN } from "@firstline/shared/user";

let session: unknown = null;
const dal = dalStandIn(() => session);
mock.module("@/lib/dal", () => dal.module);

const realFetch = globalThis.fetch;
const serviceCalls: string[] = [];
globalThis.fetch = (async (url: string | URL) => {
  serviceCalls.push(String(url));
  return new Response(JSON.stringify({ translated_text: "Hello", cache_size: 1, entries_removed: 1 }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}) as typeof fetch;

afterEach(() => {
  session = null;
  serviceCalls.length = 0;
});

afterAll(() => {
  globalThis.fetch = realFetch;
  dal.handOver();
});

const staff = { isAuth: true, userId: "u1", accountType: CLINICIAN, isAdmin: false };
const admin = { ...staff, isAdmin: true };

const post = (path: string, body?: unknown) =>
  new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe("POST /api/translate", () => {
  test("refuses a request without a staff session and calls nothing", async () => {
    const { POST } = await import("@/app/api/translate/route");
    const res = await POST(post("/api/translate", { text: "مرحبا", targetLang: "English" }));
    expect(res.status).toBe(401);
    expect(serviceCalls).toEqual([]);
  });

  test("translates for a signed-in staff member", async () => {
    session = staff;
    const { POST } = await import("@/app/api/translate/route");
    const res = await POST(post("/api/translate", { text: "مرحبا", targetLang: "English" }));
    expect(res.status).toBe(200);
    expect(serviceCalls.length).toBe(1);
  });
});

describe("translation cache routes", () => {
  test("refuse a request without a session", async () => {
    const stats = await import("@/app/api/translation/cache/stats/route");
    const clear = await import("@/app/api/translation/cache/clear/route");
    expect((await stats.GET(new Request("http://localhost/api/translation/cache/stats"))).status).toBe(401);
    expect((await clear.POST(post("/api/translation/cache/clear"))).status).toBe(401);
    expect(serviceCalls).toEqual([]);
  });

  test("refuse staff who are not admins", async () => {
    session = staff;
    const stats = await import("@/app/api/translation/cache/stats/route");
    const clear = await import("@/app/api/translation/cache/clear/route");
    expect((await stats.GET(new Request("http://localhost/api/translation/cache/stats"))).status).toBe(403);
    expect((await clear.POST(post("/api/translation/cache/clear"))).status).toBe(403);
    expect(serviceCalls).toEqual([]);
  });

  test("answer an admin", async () => {
    session = admin;
    const stats = await import("@/app/api/translation/cache/stats/route");
    const clear = await import("@/app/api/translation/cache/clear/route");
    expect((await stats.GET(new Request("http://localhost/api/translation/cache/stats"))).status).toBe(200);
    expect((await clear.POST(post("/api/translation/cache/clear"))).status).toBe(200);
    expect(serviceCalls.length).toBe(2);
  });
});
