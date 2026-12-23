// apps/web/proxy.public-pages.test.ts
// Pages that must open without a session, and only those exact addresses.
import { describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

process.env.NEXTAUTH_SECRET ??= "proxy-test-secret-not-real";

async function signedOut(path: string) {
  const res = await proxy(new NextRequest(new URL(path, "http://localhost:3000")));
  return {
    passes: res.headers.get("x-middleware-next") === "1",
    to: res.headers.get("location") ? new URL(res.headers.get("location")!).pathname : null,
  };
}

describe("public pages, signed out", () => {
  test.each([
    // Admin sign-in for outside services (Zitadel sends people here with an interaction id).
    "/oidc/login?interaction=madeup-interaction-1",
    // Without one the page itself explains how to start; it must still open.
    "/oidc/login",
    // Opened from the phone in the system browser, with no web session.
    "/verify-auth",
    // Patient portal: pages and APIs check the portal cookie or the service key themselves.
    "/portal",
    "/portal/sign-in",
    "/portal/open",
    "/api/portal/session",
    "/api/portal-bot/link",
  ])("%s opens", async (path) => {
    expect(await signedOut(path)).toEqual({ passes: true, to: null });
  });

  test.each([
    "/oidc",
    "/oidc/login/x",
    "/oidc/loginx",
    "/oidc/other",
    "/verify-auth/x",
    "/verify-authx",
    // Only /portal and /portal/… are the portal's.
    "/portalx",
    "/portal-prototype",
  ])(
    "%s still asks for sign-in",
    async (path) => {
      expect(await signedOut(path)).toEqual({ passes: false, to: "/auth/login" });
    },
  );
});
