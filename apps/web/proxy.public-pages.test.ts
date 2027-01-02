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
    // Patient portal: pages and APIs check the portal cookie or the service key themselves.
    "/portal",
    "/portal/sign-in",
    "/portal/open",
    "/api/portal/session",
    "/api/portal-bot/link",
    // The page for local staff (a link from a mission's drugs sheet) and its two routes: the
    // routes check the link's code, then the proof for that one link, themselves.
    "/mission-drugs/madeup-link",
    "/api/mission-drug-report/madeup-link",
    "/api/mission-drug-report/madeup-link/unlock",
  ])("%s opens", async (path) => {
    expect(await signedOut(path)).toEqual({ passes: true, to: null });
  });

  test.each([
    "/oidc",
    "/oidc/login/x",
    "/oidc/loginx",
    "/oidc/other",
    // The Verify-Auth tool is for administrators: sign in first.
    "/verify-auth",
    "/verify-auth/x",
    "/verify-authx",
    // Only /portal and /portal/… are the portal's.
    "/portalx",
    "/portal-prototype",
    // Only what is under /mission-drugs/ is the page for local staff.
    "/mission-drugs",
    "/mission-drugsx",
    "/mission-drugs-other/madeup-link",
  ])(
    "%s still asks for sign-in",
    async (path) => {
      expect(await signedOut(path)).toEqual({ passes: false, to: "/auth/login" });
    },
  );

  test("/verify-auth comes back to the tool after sign-in, and only that exact address", async () => {
    const back = async (path: string) => {
      const res = await proxy(new NextRequest(new URL(path, "http://localhost:3000")));
      return new URL(res.headers.get("location")!).searchParams.get("next");
    };
    expect(await back("/verify-auth")).toBe("/verify-auth");
    expect(await back("/verify-auth/x")).toBeNull();
    expect(await back("/verify-authx")).toBeNull();
  });
});
