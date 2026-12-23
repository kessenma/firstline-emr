// apps/web/lib/demo/visitorRules.test.ts
//
// A demo account of one's own, without a database (docs/features/demo-per-visitor.md): the
// visitor id's form, what is stored instead of the id and the address, the demo day, the
// limits, and the browser cookie the proxy sets on the demo's sign-in page.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { DEMO_VISITOR_EMAIL_DOMAIN, demoVisitorMark, isDemoVisitorEmail } from "@firstline/shared/demo";
import { setDemoMarkerLookupForTests } from "./config";
import {
  DEMO_VISITOR_COOKIE,
  newVisitorKey,
  parseVisitorKey,
  visitorKeyFromCookieHeader,
} from "./visitorCookie";
import {
  VISITOR_BUSY_MESSAGE,
  VISITOR_LIMITS,
  VISITOR_TOO_MANY_NEW_MESSAGE,
  demoDay,
  hashAddress,
  hashVisitorKey,
  newAddressKey,
  visitorEmail,
  visitorIdleCutoff,
  visitorLimitDecision,
  visitorTouchDue,
} from "./visitorRules";
import { proxy } from "../../proxy";

describe("the visitor id", () => {
  test("a new id is 128 random bits in base64url, and is accepted back", () => {
    const ids = new Set(Array.from({ length: 200 }, () => newVisitorKey()));
    expect(ids.size).toBe(200);
    for (const id of ids) {
      expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect(parseVisitorKey(id)).toBe(id);
    }
  });

  test("anything else counts as no id", () => {
    for (const bad of [undefined, null, 42, "", "short", "x".repeat(65), "has space in it xxxxxxxxxxx", "a/b+c=" + "x".repeat(20), { id: "x" }]) {
      expect(parseVisitorKey(bad)).toBeNull();
    }
  });

  test("only its SHA-256 is stored, and the same id always gives the same value", () => {
    const id = newVisitorKey();
    expect(hashVisitorKey(id)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashVisitorKey(id)).toBe(hashVisitorKey(id));
    expect(hashVisitorKey(id)).not.toContain(id);
    expect(hashVisitorKey(newVisitorKey())).not.toBe(hashVisitorKey(id));
  });

  test("read from the Cookie header, whatever else it holds", () => {
    const id = newVisitorKey();
    expect(visitorKeyFromCookieHeader(`a=1; ${DEMO_VISITOR_COOKIE}=${id}; b=2`)).toBe(id);
    expect(visitorKeyFromCookieHeader(`${DEMO_VISITOR_COOKIE}=nope`)).toBeNull();
    expect(visitorKeyFromCookieHeader(`${DEMO_VISITOR_COOKIE}=%E0%A4%A`)).toBeNull();
    expect(visitorKeyFromCookieHeader("other=1")).toBeNull();
    expect(visitorKeyFromCookieHeader(null)).toBeNull();
  });
});

describe("the address", () => {
  test("stored as 16 bytes of HMAC with the day's key, never as itself", () => {
    const key = newAddressKey();
    const h = hashAddress(key, "203.0.113.7");
    expect(h).toMatch(/^[0-9a-f]{32}$/);
    expect(h).toBe(hashAddress(key, "203.0.113.7"));
    expect(h).not.toBe(hashAddress(key, "203.0.113.8"));
    // Not the address itself. (Checking for "203" alone failed now and then: a random hex
    // string contains those three digits about once in 150 runs.)
    expect(h).not.toContain("203.0.113.7");
  });

  test("another day's key gives another value for the same address", () => {
    expect(hashAddress(newAddressKey(), "203.0.113.7")).not.toBe(
      hashAddress(newAddressKey(), "203.0.113.7"),
    );
  });

  test("the day runs from 03:00 UTC, when the nightly job runs", () => {
    expect(demoDay(new Date("2026-12-21T02:59:59Z"))).toBe("2026-12-20");
    expect(demoDay(new Date("2026-12-21T03:00:00Z"))).toBe("2026-12-21");
    expect(demoDay(new Date("2026-12-21T23:59:00Z"))).toBe("2026-12-21");
  });
});

describe("limits and use", () => {
  test("10 new copies per address an hour, then the limit message", () => {
    const n = VISITOR_LIMITS.newPerAddressPerHour;
    expect(visitorLimitDecision({ newFromAddress: n - 1, live: 0 })).toEqual({ ok: true });
    expect(visitorLimitDecision({ newFromAddress: n, live: 0 })).toEqual({
      ok: false,
      status: 429,
      error: VISITOR_TOO_MANY_NEW_MESSAGE,
    });
  });

  test("300 copies in use in total, then the demo is busy", () => {
    const total = VISITOR_LIMITS.liveTotal;
    expect(visitorLimitDecision({ newFromAddress: 0, live: total - 1 })).toEqual({ ok: true });
    expect(visitorLimitDecision({ newFromAddress: 0, live: total })).toEqual({
      ok: false,
      status: 503,
      error: VISITOR_BUSY_MESSAGE,
    });
  });

  test("a copy is unused after a day without use", () => {
    const now = new Date("2026-12-21T03:00:00Z");
    expect(visitorIdleCutoff(now).toISOString()).toBe("2026-12-20T03:00:00.000Z");
  });

  test("use is noted at most every 10 minutes per account", () => {
    expect(visitorTouchDue(undefined, 0)).toBe(true);
    expect(visitorTouchDue(0, 9 * 60_000)).toBe(false);
    expect(visitorTouchDue(0, 10 * 60_000)).toBe(true);
  });

  test("a copy's e-mail is never a real address, and clients can tell it is a visitor's", () => {
    const email = visitorEmail("doctor", "0b9f5a3e-1111-4222-8333-944445555666");
    expect(email).toBe(`doctor-0b9f5a3e11114222@${DEMO_VISITOR_EMAIL_DOMAIN}`);
    expect(isDemoVisitorEmail(email)).toBe(true);
    expect(isDemoVisitorEmail("sara@demo.firstline.local")).toBe(false);
  });

  test("every account of one visitor carries the same mark, another visitor's another one", () => {
    // Clients key a closed demo banner on it (demoVisitorMark in @firstline/shared/demo).
    const rowId = (first: string) => [first, "1111", "4222", "8333", "944445555666"].join("-");
    const visitor = rowId("0b9f5a3e");
    const roles = ["admin", "doctor", "triage", "anesthesia", "mental"] as const;
    const marks = roles.map((role) => demoVisitorMark(visitorEmail(role, visitor)));
    expect(new Set(marks)).toEqual(new Set(["0b9f5a3e11114222"]));
    expect(demoVisitorMark(visitorEmail("admin", rowId("7c1d2e3f")))).toBe("7c1d2e3f11114222");
  });
});

describe("the cookie on the demo's sign-in page", () => {
  let savedMode: string | undefined;
  let savedSecret: string | undefined;
  beforeEach(() => {
    savedMode = process.env.DEMO_MODE;
    savedSecret = process.env.NEXTAUTH_SECRET;
    process.env.NEXTAUTH_SECRET = "a-made-up-test-secret";
  });
  afterEach(() => {
    if (savedMode === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = savedMode;
    if (savedSecret === undefined) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = savedSecret;
    setDemoMarkerLookupForTests(null);
  });
  const demo = (on: boolean) => {
    process.env.DEMO_MODE = on ? "true" : "";
    setDemoMarkerLookupForTests(async () => on, () => {});
  };
  const get = (path: string, cookie?: string) =>
    proxy(
      new NextRequest(`https://demo.test${path}`, {
        method: "GET",
        headers: cookie ? { cookie } : {},
      }),
    );
  const setCookie = (response: Response) => response.headers.get("set-cookie") ?? "";

  test("a browser without one gets a new random id: httpOnly, Lax, secure on https", async () => {
    demo(true);
    const header = setCookie(await get("/auth/login"));
    const id = header.match(new RegExp(`${DEMO_VISITOR_COOKIE}=([^;]+)`))?.[1];
    expect(parseVisitorKey(id)).toBe(id!);
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/SameSite=lax/i);
    expect(header).toMatch(/Secure/i);
    expect(header).toMatch(/Path=\//);
  });

  test("a browser that has one keeps it", async () => {
    demo(true);
    const id = newVisitorKey();
    expect(setCookie(await get("/auth/login", `${DEMO_VISITOR_COOKIE}=${id}`))).not.toContain(
      DEMO_VISITOR_COOKIE,
    );
  });

  test("no other page sets it, and an organization's server never does", async () => {
    demo(true);
    expect(setCookie(await get("/patient-dashboard"))).not.toContain(DEMO_VISITOR_COOKIE);
    expect(setCookie(await get("/api/org/profile"))).not.toContain(DEMO_VISITOR_COOKIE);
    demo(false);
    expect(setCookie(await get("/auth/login"))).not.toContain(DEMO_VISITOR_COOKIE);
  });
});
