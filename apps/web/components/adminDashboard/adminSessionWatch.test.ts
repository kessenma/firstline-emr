// The admin dashboard's one watch for an ended session (adminSessionWatch.ts): every admin
// route answers 401 for a missing or ended session (lib/org/http.ts), and the dashboard shows
// one dialog for it, whichever section asked.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";
import { endsAdminSession, watchAdminSession } from "./adminSessionWatch";

const ORIGIN = "https://clinic.example.org";

describe("endsAdminSession", () => {
  test("a 401 from an admin or sync admin route, by path, URL or Request", () => {
    expect(endsAdminSession("/api/admin/GET/new-users?page=1", 401, ORIGIN)).toBe(true);
    expect(endsAdminSession(`${ORIGIN}/api/admin/POST/approve-users`, 401, ORIGIN)).toBe(true);
    expect(endsAdminSession(new URL("/api/powersync/sync-stats", ORIGIN), 401, ORIGIN)).toBe(true);
    expect(endsAdminSession(new Request(`${ORIGIN}/api/admin/data-exchange/jobs`), 401, ORIGIN)).toBe(true);
  });

  test("not a 401, another route, another server, or a step before sign-in: no", () => {
    expect(endsAdminSession("/api/admin/GET/new-users", 403, ORIGIN)).toBe(false);
    expect(endsAdminSession("/api/admin/GET/new-users", 500, ORIGIN)).toBe(false);
    expect(endsAdminSession("/api/user/check-authorization", 401, ORIGIN)).toBe(false);
    expect(endsAdminSession("/api/administrators", 401, ORIGIN)).toBe(false);
    expect(endsAdminSession("https://elsewhere.example.org/api/admin/GET/x", 401, ORIGIN)).toBe(false);
    expect(endsAdminSession("/api/admin/verify-user-code", 401, ORIGIN)).toBe(false);
    expect(endsAdminSession("/api/admin/validate-verification-access", 401, ORIGIN)).toBe(false);
  });
});

describe("watchAdminSession", () => {
  function host(status: number) {
    const calls: unknown[] = [];
    const response = new Response("{}", { status });
    const h = {
      location: { origin: ORIGIN },
      fetch: (async (input: RequestInfo | URL) => {
        calls.push(input);
        return response;
      }) as typeof fetch,
    };
    return { h, calls, response };
  }

  test("tells once per ended answer and hands the caller the same response", async () => {
    const { h, calls, response } = host(401);
    let ended = 0;
    const stop = watchAdminSession(() => ended++, h);
    expect(await h.fetch("/api/admin/GET/missions")).toBe(response);
    expect(ended).toBe(1);
    expect(calls).toEqual(["/api/admin/GET/missions"]);
    await h.fetch("/api/org/profile");
    expect(ended).toBe(1);
    stop();
  });

  test("a 403 (signed in, not allowed) leaves the dialog closed", async () => {
    const { h } = host(403);
    let ended = 0;
    const stop = watchAdminSession(() => ended++, h);
    await h.fetch("/api/admin/GET/missions");
    expect(ended).toBe(0);
    stop();
  });

  test("stopping puts the old fetch back, and a failing listener never breaks the request", async () => {
    const { h, response } = host(401);
    const original = h.fetch;
    const stop = watchAdminSession(() => {
      throw new Error("listener broke");
    }, h);
    expect(h.fetch).not.toBe(original);
    expect(await h.fetch("/api/admin/GET/missions")).toBe(response);
    stop();
    expect(h.fetch).toBe(original);
  });
});

test("the dashboard mounts the one dialog, and no section opens its own", () => {
  const dir = import.meta.dir;
  const dashboard = readFileSync(join(dir, "AdminDashboardView.tsx"), "utf8");
  expect(dashboard).toContain("<AdminSessionEnded />");
  const own = [...new Glob("sections/**/*.tsx").scanSync({ cwd: dir })].filter((file) =>
    readFileSync(join(dir, file), "utf8").includes("<SessionExpiredModal"),
  );
  expect(own).toEqual([]);
});
