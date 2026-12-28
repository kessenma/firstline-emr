// apps/web/lib/browserProtection/responseHeaders.test.ts
// Which headers an answer gets, by address and by how the request arrived.
import { describe, expect, test } from "bun:test";
import { NextRequest, NextResponse } from "next/server";
import {
  FRAME_CONTENT_POLICY,
  HSTS_VALUE,
  PERMISSIONS_POLICY,
  arrivedOverHttps,
  hstsSwitchedOn,
  keepsOwnCacheRule,
  protectionHeaders,
  reportOnlyContentPolicy,
  withProtectionHeaders,
} from "./responseHeaders";

const ENV = { NODE_ENV: "production" };
const headersOf = (pathname: string, https = true, env: Record<string, string | undefined> = ENV, search = "") =>
  Object.fromEntries(
    protectionHeaders({ pathname, https, searchParams: new URLSearchParams(search) }, env).map(([k, v]) => [
      k.toLowerCase(),
      v,
    ]),
  );

describe("protectionHeaders", () => {
  test.each(["/", "/auth/login", "/patient/x1", "/telegram-patient/x1", "/api/patient", "/api/org/profile", "/icon.png"])(
    "%s: the headers every answer carries",
    (pathname) => {
      const h = headersOf(pathname);
      expect(h["x-content-type-options"]).toBe("nosniff");
      expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
      expect(h["permissions-policy"]).toBe(PERMISSIONS_POLICY);
      expect(h["x-frame-options"]).toBe("SAMEORIGIN");
      expect(h["strict-transport-security"]).toBe(HSTS_VALUE);
    },
  );

  test("HSTS: one year, this host only, and only for a request that arrived over https", () => {
    expect(HSTS_VALUE).toBe("max-age=31536000");
    expect(headersOf("/auth/login", true)["strict-transport-security"]).toBe(HSTS_VALUE);
    expect(headersOf("/auth/login", false)["strict-transport-security"]).toBeUndefined();
    expect(headersOf("/api/patient", false)["strict-transport-security"]).toBeUndefined();
  });

  test("HSTS can be switched off with SEND_HSTS, and is on by default", () => {
    for (const value of [undefined, "", "true", "1", "on", "yes", "anything"]) {
      expect(hstsSwitchedOn({ SEND_HSTS: value })).toBe(true);
    }
    for (const value of ["false", "FALSE", " false ", "0", "off", "no"]) {
      expect(hstsSwitchedOn({ SEND_HSTS: value })).toBe(false);
      expect(headersOf("/auth/login", true, { ...ENV, SEND_HSTS: value })["strict-transport-security"]).toBeUndefined();
    }
  });

  test("pages, redirects and public files: the framing rule enforced, the rest report-only", () => {
    for (const pathname of ["/", "/auth/login", "/patient/x1", "/apiary", "/icon.png"]) {
      const h = headersOf(pathname);
      expect(h["content-security-policy"]).toBe(FRAME_CONTENT_POLICY);
      expect(h["content-security-policy-report-only"]).toBe(reportOnlyContentPolicy(ENV));
      expect(h["cache-control"]).toBeUndefined();
    }
  });

  test("API answers: no-store, and no content policy of the proxy's (a route's own stays)", () => {
    for (const pathname of ["/api", "/api/patient", "/api/patient/x1/notes", "/api/auth/session", "/api/telegram-intake-form/x1"]) {
      const h = headersOf(pathname);
      expect(h["cache-control"]).toBe("no-store");
      expect(h["content-security-policy"]).toBeUndefined();
      expect(h["content-security-policy-report-only"]).toBeUndefined();
    }
  });

  test("addresses whose route chooses its own cache rule keep it", () => {
    for (const [pathname, search] of [
      ["/api/org/profile", ""],
      ["/api/org/logo/192", ""],
      ["/api/org/legal/patient_agreement", "lang=English"],
      ["/api/fhir", ""],
      ["/api/fhir/metadata", ""],
      ["/api/fhir/.well-known/smart-configuration", ""],
      ["/api/patient/realtime", ""],
      ["/api/telegram-thread/realtime", "chatId=1"],
      ["/api/media/get-signed-url", "filePath=a%2Fb.pdf&proxy=true"],
    ]) {
      expect(`${pathname}: ${headersOf(pathname, true, ENV, search)["cache-control"]}`).toBe(`${pathname}: undefined`);
    }
  });

  test("near misses of those addresses get no-store", () => {
    for (const [pathname, search] of [
      ["/api/org", ""],
      ["/api/organization", ""],
      ["/api/fhirx", ""],
      ["/api/patient/realtime/x1", ""],
      ["/api/patient/x1/realtime", ""],
      // the same route answering a signed link as JSON
      ["/api/media/get-signed-url", "filePath=a%2Fb.pdf"],
      ["/api/media/get-signed-url", "filePath=a%2Fb.pdf&proxy=false"],
      ["/api/media/get-signed-url/x1", "proxy=true"],
    ]) {
      expect(keepsOwnCacheRule(pathname, new URLSearchParams(search))).toBe(false);
      expect(headersOf(pathname, true, ENV, search)["cache-control"]).toBe("no-store");
    }
  });
});

describe("arrivedOverHttps", () => {
  test.each([
    ["https", "http:", true],
    ["HTTPS", "http:", true],
    ["https, http", "http:", true],
    ["http", "https:", false],
    ["http, https", "https:", false],
    [null, "https:", true],
    [null, "http:", false],
    ["", "https:", true],
    [undefined, "http:", false],
  ] as const)("X-Forwarded-Proto %p, own address %p: %p", (forwarded, own, expected) => {
    expect(arrivedOverHttps(forwarded, own)).toBe(expected);
  });
});

describe("reportOnlyContentPolicy", () => {
  const directives = (env: Record<string, string | undefined>) =>
    Object.fromEntries(
      reportOnlyContentPolicy(env)
        .split("; ")
        .map((d) => [d.split(" ")[0], d.split(" ").slice(1)]),
    );

  test("with nothing configured: the app's own address only", () => {
    const d = directives(ENV);
    expect(d["default-src"]).toEqual(["'self'"]);
    expect(d["script-src"]).toEqual(["'self'", "'unsafe-inline'"]);
    expect(d["img-src"]).toEqual(["'self'", "data:", "blob:"]);
    expect(d["connect-src"]).toEqual(["'self'"]);
    expect(d["frame-src"]).toEqual(["'self'", "blob:"]);
    expect(d["object-src"]).toEqual(["'none'"]);
    expect(d["base-uri"]).toEqual(["'self'"]);
    expect(d["form-action"]).toEqual(["'self'"]);
  });

  test("names no reporting address and no framing rule (ignored in report-only form)", () => {
    const policy = reportOnlyContentPolicy({ ...ENV, NEXTAUTH_URL: "https://emr.example.org" });
    expect(policy).not.toMatch(/report-uri|report-to|frame-ancestors/);
  });

  test("the server's public address, the call service and the analytics console come from the settings", () => {
    const d = directives({
      ...ENV,
      NEXTAUTH_URL: "https://emr.example.org",
      NEXT_PUBLIC_LIVEKIT_URL: "wss://calls.example.org",
      NEXT_PUBLIC_ANALYTICS_URL: "https://stats.example.org/login",
    });
    expect(d["img-src"]).toContain("https://emr.example.org");
    expect(d["media-src"]).toContain("https://emr.example.org");
    expect(d["connect-src"]).toEqual(["'self'", "https://emr.example.org", "wss://calls.example.org", "https://calls.example.org"]);
    expect(d["frame-src"]).toEqual(["'self'", "blob:", "https://stats.example.org"]);
  });

  test("stored files come from this server only: the storage service's address is never named", () => {
    const d = directives({ ...ENV, OBJECT_STORAGE_ENDPOINT: "storage.example.org" });
    expect(d["img-src"]).toEqual(["'self'", "data:", "blob:"]);
    expect(d["media-src"]).toEqual(["'self'", "data:", "blob:"]);
    expect(d["connect-src"]).toEqual(["'self'"]);
    expect(reportOnlyContentPolicy({ ...ENV, OBJECT_STORAGE_ENDPOINT: "http://127.0.0.1:9100/" })).not.toContain("9100");
  });

  test("the public address keeps its scheme and port", () => {
    expect(directives({ ...ENV, NEXTAUTH_URL: "http://localhost:3000/" })["img-src"]).toContain(
      "http://localhost:3000",
    );
  });

  test("the server-side call address is used when the public one is not set; plain ws stays plain", () => {
    expect(directives({ ...ENV, LIVEKIT_URL: "ws://10.0.0.5:7880" })["connect-src"]).toEqual([
      "'self'",
      "ws://10.0.0.5:7880",
      "http://10.0.0.5:7880",
    ]);
  });

  test("settings that are not addresses add nothing", () => {
    const d = directives({ ...ENV, NEXTAUTH_URL: "  ", NEXT_PUBLIC_LIVEKIT_URL: "not an address" });
    expect(d["img-src"]).toEqual(["'self'", "data:", "blob:"]);
    expect(d["connect-src"]).toEqual(["'self'"]);
  });

  test("only a development server allows evaluated script", () => {
    expect(directives({ NODE_ENV: "development" })["script-src"]).toContain("'unsafe-eval'");
    expect(directives({ NODE_ENV: "production" })["script-src"]).not.toContain("'unsafe-eval'");
  });
});

describe("withProtectionHeaders", () => {
  test("reads the address and the forwarded scheme from the request", () => {
    const plain = withProtectionHeaders(new NextRequest("http://emr.test/api/patient?x=1"), NextResponse.next());
    expect(plain.headers.get("cache-control")).toBe("no-store");
    expect(plain.headers.get("strict-transport-security")).toBeNull();

    const forwarded = withProtectionHeaders(
      new NextRequest("http://emr.test/auth/login", { headers: { "x-forwarded-proto": "https" } }),
      NextResponse.next(),
    );
    expect(forwarded.headers.get("strict-transport-security")).toBe(HSTS_VALUE);
    expect(forwarded.headers.get("content-security-policy")).toBe(FRAME_CONTENT_POLICY);
  });

  test("works on a plain Request too (the upload gate's own answers)", () => {
    const res = withProtectionHeaders(
      new Request("https://emr.test/api/patient/x1/upload-photo", { method: "POST" }),
      NextResponse.json({ error: "x" }, { status: 403 }),
    );
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("strict-transport-security")).toBe(HSTS_VALUE);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
