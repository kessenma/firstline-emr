// apps/web/proxy.headers.test.ts
// Every answer that leaves the proxy carries the browser protection headers.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import { proxy } from "./proxy";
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
