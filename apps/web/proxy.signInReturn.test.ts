// apps/web/proxy.signInReturn.test.ts
//
// A signed-out /admin?section=<id> link (a notice, a setup step) goes to sign-in and comes back
// to the same section afterwards, never to another site (lib/signInReturn.ts, admin parity W4).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import { proxy } from "./proxy";
import { adminReturnPath, postLoginPath } from "./lib/signInReturn";

const SECRET = "proxy-test-secret-not-real";
const BASE = "http://localhost:3000";
let saved: string | undefined;

beforeAll(() => {
  saved = process.env.NEXTAUTH_SECRET;
  process.env.NEXTAUTH_SECRET = SECRET;
});
afterAll(() => {
  if (saved === undefined) delete process.env.NEXTAUTH_SECRET;
  else process.env.NEXTAUTH_SECRET = saved;
});

async function run(path: string, cookie?: string) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  const res = await proxy(new NextRequest(new URL(path, BASE), { headers }));
  const location = res.headers.get("location");
  return { passes: res.headers.get("x-middleware-next") === "1", to: location ? new URL(location) : null };
}

async function session(isAdmin: boolean) {
  const token = await encode({ token: { sub: "user-1", id: "user-1", isAdmin }, secret: SECRET });
  return `next-auth.session-token=${token}`;
}

describe("signed out on the admin page", () => {
  test("a section link goes to sign-in with the section kept", async () => {
    const { to } = await run("/admin?section=statistics");
    expect(to?.origin).toBe(BASE);
    expect(to?.pathname).toBe("/auth/login");
    expect(to?.searchParams.get("next")).toBe("/admin?section=statistics");
  });

  test("the two-factor reset link keeps its email", async () => {
    const { to } = await run("/admin?section=password-reset&email=sam%40example.test");
    expect(to?.searchParams.get("next")).toBe("/admin?section=password-reset&email=sam%40example.test");
  });

  test("plain /admin comes back to the grid; unknown sections and other parts are dropped", async () => {
    expect((await run("/admin")).to?.searchParams.get("next")).toBe("/admin");
    expect((await run("/admin?section=nope")).to?.searchParams.get("next")).toBe("/admin");
    const { to } = await run("/admin?section=statistics&next=https://example.com&email=a%40b.c");
    expect(to?.searchParams.get("next")).toBe("/admin?section=statistics");
  });

  test("other admin addresses still go home first, as before", async () => {
    expect((await run("/admin/x.y")).to?.pathname).toBe("/");
    expect((await run("/adminDashboard?section=statistics")).to?.pathname).toBe("/");
  });
});

describe("signed in", () => {
  test("a non-admin still goes home, with nothing carried", async () => {
    const { to } = await run("/admin?section=statistics", await session(false));
    expect(to?.pathname).toBe("/");
    expect(to?.search).toBe("");
  });

  test("an admin opens the page", async () => {
    expect((await run("/admin?section=statistics", await session(true))).passes).toBe(true);
  });
});

describe("postLoginPath (where the sign-in page sends people)", () => {
  test("an admin section comes back, rebuilt from its parts", () => {
    expect(postLoginPath("/admin?section=statistics")).toBe("/admin?section=statistics");
    expect(postLoginPath("/admin")).toBe("/admin");
    expect(postLoginPath("/admin?section=password-reset&email=sam%40example.test")).toBe(
      "/admin?section=password-reset&email=sam%40example.test",
    );
    expect(postLoginPath("/admin?section=statistics&email=sam%40example.test")).toBe("/admin?section=statistics");
    expect(postLoginPath("/admin?section=nope")).toBe("/admin");
    expect(postLoginPath("/admin?section=statistics#x")).toBe("/admin");
  });

  test("the earlier shapes still work", () => {
    const go = "/go/0b0e0f3c-1d2a-4c55-9e7b-6f1a2b3c4d5e";
    expect(postLoginPath(go)).toBe(go);
    expect(postLoginPath("/verify-auth")).toBe("/verify-auth");
    expect(postLoginPath(null)).toBe("/home");
    expect(postLoginPath("")).toBe("/home");
  });

  test.each([
    "https://example.com/admin?section=statistics",
    "//example.com/admin",
    "/\\example.com",
    "/admin/../home",
    "/adminx?section=statistics",
    "/admin/?section=statistics",
    "/admin@example.com",
    "javascript:alert(1)",
    "/home?x=/admin",
  ])("%s goes home", (next: string) => {
    expect(postLoginPath(next)).toBe("/home");
  });

  test("whatever comes in, the answer is a path on this server", () => {
    const tries = [
      "/admin?section=password-reset&email=a@b.c%0d%0aSet-Cookie:x",
      "/admin?section=password-reset&email=%2F%2Fexample.com",
      "/admin?section=password-reset&email=" + "a".repeat(300) + "@b.c",
    ];
    for (const next of tries) {
      const out = postLoginPath(next);
      expect(out.startsWith("/admin")).toBe(true);
      expect(new URL(out, BASE).origin).toBe(BASE);
    }
    expect(postLoginPath(tries[0])).toBe("/admin?section=password-reset");
    expect(postLoginPath(tries[2])).toBe("/admin?section=password-reset");
  });

  test("adminReturnPath keeps only what opens a section", () => {
    expect(adminReturnPath(new URLSearchParams("section=appearance&tab=2"))).toBe("/admin?section=appearance");
    expect(adminReturnPath(new URLSearchParams(""))).toBe("/admin");
  });
});
