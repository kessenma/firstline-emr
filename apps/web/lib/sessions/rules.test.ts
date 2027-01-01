// apps/web/lib/sessions/rules.test.ts
// What a staff session row is made of, without a database.
import { describe, expect, test } from "bun:test";
import { STAFF_SESSION_END_CODES } from "@firstline/shared/user";
import jwt from "jsonwebtoken";
import { signSessionToken } from "@/lib/sessionToken";
import {
  STAFF_SESSION_DAYS,
  STAFF_SESSION_END_REASONS,
  clientAddress,
  deviceLabel,
  isStaffSessionEndReason,
  isStaffSessionId,
  signInHeaders,
  staffSessionExpiry,
  statedNumber,
} from "./rules";

const SAFARI_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";
const CHROME_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const EDGE_WINDOWS = `${CHROME_WINDOWS} Edg/131.0.0.0`;
const FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";
const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";

describe("how long a session lasts today", () => {
  test("as long as the session token it is signed into", () => {
    const token = signSessionToken({ id: "u-1", email: "rana@example.test" }, 0, "made-up-secret-for-rules");
    const claims = jwt.decode(token) as { iat: number; exp: number };
    expect(claims.exp - claims.iat).toBe(STAFF_SESSION_DAYS * 24 * 3600);
    const now = new Date("2026-12-24T08:00:00Z");
    expect(staffSessionExpiry(now).toISOString()).toBe("2027-01-23T08:00:00.000Z");
  });
});

describe("end reasons", () => {
  test("the five of the plan, and nothing else", () => {
    expect([...STAFF_SESSION_END_REASONS]).toEqual(["signed_out", "ended_by_you", "ended_by_admin", "idle", "max_age"]);
    // One code for each in @firstline/shared/user, for the 401 and the sign-in page.
    expect([...STAFF_SESSION_END_REASONS]).toEqual(Object.keys(STAFF_SESSION_END_CODES) as never);
    for (const reason of STAFF_SESSION_END_REASONS) expect(isStaffSessionEndReason(reason)).toBe(true);
    for (const other of ["", "expired", "SIGNED_OUT", null, 3]) expect(isStaffSessionEndReason(other)).toBe(false);
  });
});

describe("session ids", () => {
  test("a UUID is one; anything else is not", () => {
    expect(isStaffSessionId(crypto.randomUUID())).toBe(true);
    for (const other of ["", "u-1", "not-a-uuid-at-all", 7, null, undefined, {}]) {
      expect(isStaffSessionId(other)).toBe(false);
    }
  });
});

describe("device label", () => {
  const h = (agent: string) => ({ "user-agent": agent });

  test("browsers: the browser and the system, in a few words", () => {
    expect(deviceLabel(h(SAFARI_MAC), "web")).toBe("Safari on Mac");
    expect(deviceLabel(h(CHROME_WINDOWS), "web")).toBe("Chrome on Windows");
    expect(deviceLabel(h(EDGE_WINDOWS), "web")).toBe("Edge on Windows");
    expect(deviceLabel(h(FIREFOX_LINUX), "web")).toBe("Firefox on Linux");
    expect(deviceLabel(h(SAFARI_IPHONE), "web")).toBe("Safari on iPhone");
    expect(deviceLabel(h("curl/8.7.1"), "web")).toBe("A browser");
    expect(deviceLabel({}, "web")).toBeNull();
    expect(deviceLabel(undefined, "web")).toBeNull();
  });

  test("phones: the app and the system", () => {
    expect(deviceLabel(h("Firstline/141 CFNetwork/1568 Darwin/24.2.0"), "phone")).toBe("Firstline on iPhone");
    expect(deviceLabel(h("okhttp/4.12.0"), "phone")).toBe("Firstline on Android");
    expect(deviceLabel({}, "phone")).toBe("Firstline phone app");
  });

  test("reads a Headers object as well as a plain one, and never keeps the header itself", () => {
    expect(deviceLabel(new Headers({ "user-agent": SAFARI_MAC }), "web")).toBe("Safari on Mac");
    const label = deviceLabel(h(`${CHROME_WINDOWS} made-up-extra/1.0`), "web")!;
    expect(label.length).toBeLessThanOrEqual(80);
    expect(label).not.toContain("made-up-extra");
  });
});

describe("client address", () => {
  test("the entry the reverse proxy added: the last of X-Forwarded-For, else X-Real-IP", () => {
    expect(clientAddress({ "x-forwarded-for": "198.51.100.4, 203.0.113.7" })).toBe("203.0.113.7");
    expect(clientAddress(new Headers({ "x-real-ip": " 203.0.113.9 " }))).toBe("203.0.113.9");
    expect(clientAddress({})).toBeNull();
    expect(clientAddress(undefined)).toBeNull();
    expect(clientAddress({ "x-forwarded-for": "x".repeat(60) })!.length).toBe(45);
  });
});

describe("what is copied out of a sign-in request", () => {
  test("only the device and address headers", () => {
    const kept = signInHeaders({
      "user-agent": SAFARI_MAC,
      "x-forwarded-for": "203.0.113.7",
      cookie: "next-auth.session-token=made-up",
      authorization: "Bearer made-up",
    });
    expect(Object.keys(kept).sort()).toEqual(["user-agent", "x-forwarded-for"]);
    expect(signInHeaders(undefined)).toEqual({});
  });
});

describe("a stated data shape", () => {
  test("kept only when it is a whole number of 1 or more", () => {
    expect(statedNumber(1)).toBe(1);
    expect(statedNumber(3)).toBe(3);
    for (const other of [0, -1, 1.5, "2", null, undefined, Number.NaN]) expect(statedNumber(other)).toBeNull();
  });
});
