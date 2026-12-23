// apps/web/proxy.headers.test.ts
// Every answer that leaves the proxy carries the browser protection headers, and a changing
// request that carries a cookie is accepted only from this server's own pages.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import { proxy } from "./proxy";
import { CROSS_SITE_CODE } from "./lib/browserProtection/requestOrigin";
import { FRAME_CONTENT_POLICY, HSTS_VALUE } from "./lib/browserProtection/responseHeaders";

const SECRET = "proxy-test-secret-not-real";
const HOST = "emr.test";
const OWN = `https://${HOST}`;

let saved: Record<string, string | undefined> = {};
let sessionCookie = "";
const warn = console.warn;

beforeAll(async () => {
  saved = {
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL,
    SEND_HSTS: process.env.SEND_HSTS,
    DEMO_MODE: process.env.DEMO_MODE,
  };
  process.env.NEXTAUTH_SECRET = SECRET;
  process.env.NEXTAUTH_URL = OWN;
  delete process.env.SEND_HSTS;
  delete process.env.DEMO_MODE;
  console.warn = () => {};
  const token = await encode({ token: { sub: "user-1", id: "user-1", isAdmin: false }, secret: SECRET });
  // The configured address is https, so the session cookie has its secure name.
  sessionCookie = `__Secure-next-auth.session-token=${token}`;
});
afterAll(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  console.warn = warn;
});

interface Sent {
  method?: string;
  cookie?: string;
  origin?: string;
  site?: string;
  bearer?: string;
  /** As a TLS-ending reverse proxy forwards it. */
  https?: boolean;
}

async function send(path: string, sent: Sent = {}) {
  const headers = new Headers({ host: HOST });
  if (sent.cookie) headers.set("cookie", sent.cookie);
  if (sent.origin) headers.set("origin", sent.origin);
  if (sent.site) headers.set("sec-fetch-site", sent.site);
  if (sent.bearer) headers.set("authorization", `Bearer ${sent.bearer}`);
  if (sent.https !== false) headers.set("x-forwarded-proto", "https");
  const res = await proxy(new NextRequest(new URL(path, `http://${HOST}`), { method: sent.method ?? "GET", headers }));
  return {
    res,
    passes: res.headers.get("x-middleware-next") === "1",
    header: (name: string) => res.headers.get(name),
  };
}

function expectEveryAnswerHeaders(header: (name: string) => string | null) {
  expect(header("x-content-type-options")).toBe("nosniff");
  expect(header("referrer-policy")).toBe("strict-origin-when-cross-origin");
  expect(header("permissions-policy")).toContain("camera=(self)");
  expect(header("x-frame-options")).toBe("SAMEORIGIN");
  expect(header("strict-transport-security")).toBe(HSTS_VALUE);
}

describe("headers on what the proxy lets through", () => {
  test.each(["/auth/login", "/telegram-patient/x1", "/call", "/icon.png"])("page or file open to all: %s", async (path) => {
    const { passes, header } = await send(path);
    expect(passes).toBe(true);
    expectEveryAnswerHeaders(header);
    expect(header("content-security-policy")).toBe(FRAME_CONTENT_POLICY);
    expect(header("content-security-policy-report-only")).toContain("default-src 'self'");
    expect(header("cache-control")).toBeNull();
  });

  test("a signed-in page", async () => {
    const { passes, header } = await send("/patient-dashboard", { cookie: sessionCookie });
    expect(passes).toBe(true);
    expectEveryAnswerHeaders(header);
    expect(header("content-security-policy")).toBe(FRAME_CONTENT_POLICY);
  });

  test.each(["/api/patient", "/api/auth/session", "/api/telegram-intake-form/x1", "/api/telegram-thread/x1"])(
    "API address: %s",
    async (path) => {
      const { passes, header } = await send(path, { cookie: sessionCookie });
      expect(passes).toBe(true);
      expectEveryAnswerHeaders(header);
      expect(header("cache-control")).toBe("no-store");
      expect(header("content-security-policy")).toBeNull();
      expect(header("content-security-policy-report-only")).toBeNull();
    },
  );

  test.each([
    "/api/org/profile",
    "/api/org/logo/192",
    "/api/fhir/metadata",
    "/api/patient/realtime",
    "/api/telegram-thread/realtime?chatId=1",
    "/api/media/get-signed-url?filePath=a.pdf&proxy=true",
  ])("API address that keeps its own cache rule and content policy: %s", async (path) => {
    const { passes, header } = await send(path, { cookie: sessionCookie });
    expect(passes).toBe(true);
    expectEveryAnswerHeaders(header);
    expect(header("cache-control")).toBeNull();
    expect(header("content-security-policy")).toBeNull();
  });
});

describe("headers on what the proxy answers itself", () => {
  test("redirect to sign-in", async () => {
    const { res, header } = await send("/patient-dashboard");
    expect(res.status).toBe(307);
    expect(new URL(header("location")!).pathname).toBe("/auth/login");
    expectEveryAnswerHeaders(header);
    expect(header("content-security-policy")).toBe(FRAME_CONTENT_POLICY);
  });

  test("redirect of a reset link and of a non-admin away from /admin", async () => {
    for (const [path, cookie] of [
      ["/reset-password?code=abc", undefined],
      ["/admin", sessionCookie],
    ] as const) {
      const { res, header } = await send(path, { cookie });
      expect(res.status).toBe(307);
      expectEveryAnswerHeaders(header);
    }
  });

  test("refusal of a command-line key", async () => {
    const { res, header } = await send("/api/patient", { bearer: "flc_made_up" });
    expect(res.status).toBe(401);
    expectEveryAnswerHeaders(header);
    expect(header("cache-control")).toBe("no-store");
  });
});

describe("Strict-Transport-Security", () => {
  test("not sent to a request that arrived over plain http", async () => {
    for (const path of ["/auth/login", "/api/patient", "/patient-dashboard"]) {
      const { header } = await send(path, { https: false });
      expect(header("strict-transport-security")).toBeNull();
      expect(header("x-content-type-options")).toBe("nosniff");
    }
  });

  test("SEND_HSTS=false switches it off and nothing else", async () => {
    process.env.SEND_HSTS = "false";
    try {
      const { header } = await send("/auth/login");
      expect(header("strict-transport-security")).toBeNull();
      expect(header("x-frame-options")).toBe("SAMEORIGIN");
      expect(header("content-security-policy")).toBe(FRAME_CONTENT_POLICY);
    } finally {
      delete process.env.SEND_HSTS;
    }
  });
});

describe("request-origin check in the proxy", () => {
  const CHANGING = ["POST", "PUT", "PATCH", "DELETE"] as const;
  const PATHS = ["/api/patient/x1", "/api/user-settings", "/api/auth/callback/credentials", "/api/telegram-intake-form/x1"];

  test("session cookie and another site: 403 with the code, before the route", async () => {
    for (const method of CHANGING) {
      for (const path of PATHS) {
        for (const origin of ["https://other.example", "https://files.emr.test", "http://emr.test", "null"]) {
          const { res, passes, header } = await send(path, { method, cookie: sessionCookie, origin });
          const label = `${method} ${path} from ${origin}`;
          expect(`${label}: ${res.status} ${passes}`).toBe(`${label}: 403 false`);
          expect((await res.json()).code).toBe(CROSS_SITE_CODE);
          expectEveryAnswerHeaders(header);
          expect(header("cache-control")).toBe("no-store");
        }
      }
    }
  });

  test("no Origin but a fetch word that names another site: refused", async () => {
    for (const site of ["cross-site", "same-site"]) {
      const { res } = await send("/api/patient/x1", { method: "PATCH", cookie: sessionCookie, site });
      expect(res.status).toBe(403);
    }
  });

  test("the app's own pages go through", async () => {
    for (const method of CHANGING) {
      for (const path of PATHS) {
        const { passes } = await send(path, { method, cookie: sessionCookie, origin: OWN });
        expect(`${method} ${path}: ${passes}`).toBe(`${method} ${path}: true`);
      }
    }
    const sameOriginFetch = await send("/api/patient/x1", { method: "PATCH", cookie: sessionCookie, site: "same-origin" });
    expect(sameOriginFetch.passes).toBe(true);
  });

  test("the address the browser used counts even when it is not the configured one", async () => {
    process.env.NEXTAUTH_URL = "https://another-name.test";
    try {
      const { passes } = await send("/api/patient/x1", { method: "PATCH", cookie: sessionCookie, origin: OWN });
      expect(passes).toBe(true);
    } finally {
      process.env.NEXTAUTH_URL = OWN;
    }
  });

  test("a Bearer token without a cookie is not checked (phone app, command line, service keys)", async () => {
    for (const method of CHANGING) {
      for (const origin of [undefined, "https://other.example", "null"]) {
        const { passes } = await send("/api/patient/x1", { method, bearer: "made-up-token", origin });
        expect(`${method} ${origin}: ${passes}`).toBe(`${method} ${origin}: true`);
      }
    }
    const serviceKey = await send("/api/telegram-thread/save-message", { method: "POST", bearer: "made-up-key" });
    expect(serviceKey.passes).toBe(true);
  });

  test("neither Origin nor a fetch word: let through (scripts, older browsers)", async () => {
    for (const method of CHANGING) {
      const { passes } = await send("/api/patient/x1", { method, cookie: sessionCookie });
      expect(`${method}: ${passes}`).toBe(`${method}: true`);
    }
  });

  test("reads are never refused", async () => {
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      const { passes } = await send("/api/patient/x1", { method, cookie: sessionCookie, origin: "https://other.example" });
      expect(`${method}: ${passes}`).toBe(`${method}: true`);
    }
  });
});
