// apps/web/proxy.test.ts
// Signed-out requests: pages go to sign-in, real files from public/ load.
import { describe, expect, test } from "bun:test";
import { readdirSync, statSync } from "fs";
import { extname, join, relative } from "path";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import { proxy } from "./proxy";
import { isPublicStaticFile, STATIC_FILE_EXTENSIONS } from "./lib/publicFiles";

const SECRET = "proxy-test-secret-not-real";
process.env.NEXTAUTH_SECRET = SECRET;

const BASE = "http://localhost:3000";

async function run(path: string, cookie?: string) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  const res = await proxy(new NextRequest(new URL(path, BASE), { headers }));
  return {
    passes: res.headers.get("x-middleware-next") === "1",
    location: res.headers.get("location"),
  };
}

function publicFiles(dir = join(import.meta.dir, "public")): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return publicFiles(full);
    return ["/" + relative(join(import.meta.dir, "public"), full)];
  });
}

// Component sources kept under public/; nothing requests them by address.
const servedFiles = publicFiles().filter((p) => extname(p) !== ".tsx");

describe("proxy, signed out", () => {
  test.each([
    "/admin/x.y",
    "/patients/a.b",
    "/patient/a.b",
    "/patient/a.png",
    "/patient/a.js",
    "/patient-dashboard/list.css",
    "/messages/note.txt",
    "/assets/%2e%2e/patient/a.png",
    "/.hidden/a.png",
    // Only the push gateway's check folder opens under /.well-known/.
    "/.well-known/other",
    "/.well-known/firstline-pushx/abc",
  ])("%s goes to sign-in", async (path) => {
    const res = await run(path);
    expect(res.passes).toBe(false);
    expect(res.location).not.toBeNull();
    const to = new URL(res.location!).pathname;
    // /admin sends non-admins home, which in turn asks for sign-in.
    expect(path.startsWith("/admin") ? ["/", "/auth/login"] : ["/auth/login"]).toContain(to);
  });

  test.each([
    "/favicon.ico",
    "/icon.png",
    "/apple-icon.png",
    "/opengraph-image.png",
    "/.well-known/apple-app-site-association",
    // The push gateway's address check (app/.well-known/firstline-push/[token]/route.ts).
    "/.well-known/firstline-push/abcdef0123456789abcdef0123456789",
    ...servedFiles,
  ])("%s loads", async (path) => {
    expect(await run(path)).toEqual({ passes: true, location: null });
  });

  test("public/ holds only kinds of files the proxy knows", () => {
    const unknown = servedFiles.filter((p) => !isPublicStaticFile(p));
    // A new kind of file or folder in public/: add it in lib/publicFiles.ts.
    expect(unknown).toEqual([]);
    expect(STATIC_FILE_EXTENSIONS.has("png")).toBe(true);
    expect(servedFiles.length).toBeGreaterThan(10);
  });

  test("sign-in page and public routes still load", async () => {
    for (const path of ["/auth/login", "/api/health", "/api/org/profile"]) {
      expect((await run(path)).passes).toBe(true);
    }
  });
});

describe("proxy, signed in", () => {
  test("pages with a dot in the address still load for a session", async () => {
    const token = await encode({
      token: { sub: "user-1", id: "user-1", isAdmin: false },
      secret: SECRET,
    });
    const res = await run("/patient/a.b", `next-auth.session-token=${token}`);
    expect(res.passes).toBe(true);
  });
});

describe("isPublicStaticFile", () => {
  test("needs a known extension at the top level or under /assets/", () => {
    expect(isPublicStaticFile("/assets/images/logo.svg")).toBe(true);
    expect(isPublicStaticFile("/encoderWorker.min.js")).toBe(true);
    expect(isPublicStaticFile("/assets/images/logo.exe")).toBe(false);
    expect(isPublicStaticFile("/home/logo.svg")).toBe(false);
    expect(isPublicStaticFile("/admin/x.y")).toBe(false);
    expect(isPublicStaticFile("/assets//logo.svg")).toBe(false);
    expect(isPublicStaticFile("/")).toBe(false);
    expect(isPublicStaticFile("/.png")).toBe(false);
  });
});
