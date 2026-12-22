// apps/web/lib/demo/ownRights.test.ts
//
// A visitor's own admin rights (POST /api/demo/me), without a database: whose rights are
// switched, what is refused, and that nothing answers on a server that isn't a demo. The switch
// itself runs against a database in entryChoice.db.test.ts.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDemoBlocked } from "@firstline/shared/demo";
import { setDemoMarkerLookupForTests } from "./config";
import { setOwnAdminRights } from "./ownRights";
import { CLINICIAN } from "@firstline/shared/user";

const VISITOR = "c0ffee00-0000-4000-8000-000000000001";
const SEEDED = "c0ffee00-0000-4000-8000-000000000002";

let savedMode: string | undefined;
let markerLookups = 0;

function server(mode: string | undefined, marker: boolean) {
  if (mode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = mode;
  markerLookups = 0;
  setDemoMarkerLookupForTests(
    async () => {
      markerLookups += 1;
      return marker;
    },
    () => {},
  );
}

/** Switches rights for the visitor's copy only, as lib/demo/visitors.ts does. */
function switcher() {
  const calls: Array<[string, boolean]> = [];
  const setRights = async (userId: string, on: boolean) => {
    calls.push([userId, on]);
    return userId === VISITOR;
  };
  return { calls, setRights };
}

const send = (s: ReturnType<typeof switcher>, body: unknown, userId: string | null = VISITOR) =>
  setOwnAdminRights({
    bodyText: typeof body === "string" ? body : JSON.stringify(body),
    userId,
    setRights: s.setRights,
  });

beforeEach(() => {
  savedMode = process.env.DEMO_MODE;
  server("true", true);
});
afterEach(() => {
  if (savedMode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = savedMode;
  setDemoMarkerLookupForTests(null);
});

describe("POST /api/demo/me (lib/demo/ownRights.ts)", () => {
  test("a server that isn't a demo answers 404, signed in or not, and switches nothing", async () => {
    const s = switcher();
    server(undefined, true);
    expect((await send(s, { adminRights: true })).status).toBe(404);
    expect((await send(s, { adminRights: true }, null)).status).toBe(404);
    expect((await send(s, { adminRights: true, demo: true })).status).toBe(404);
    expect(markerLookups).toBe(0);
    server("true", false);
    expect((await send(s, { adminRights: true })).status).toBe(404);
    expect(s.calls).toEqual([]);
  });

  test("nobody signed in: 401 before the body is read", async () => {
    const s = switcher();
    expect(await send(s, { adminRights: true }, null)).toEqual({ status: 401, body: { error: "Unauthorized" } });
    expect((await send(s, "{oops", null)).status).toBe(401);
    expect(s.calls).toEqual([]);
  });

  test("a visitor's own account: on and off, and the answer says which", async () => {
    const s = switcher();
    expect(await send(s, { adminRights: true })).toEqual({ status: 200, body: { ok: true, adminRights: true } });
    expect(await send(s, { adminRights: false })).toEqual({ status: 200, body: { ok: true, adminRights: false } });
    expect(s.calls).toEqual([
      [VISITOR, true],
      [VISITOR, false],
    ]);
  });

  test("a seeded account stays as seeded: the demo's 403, and nothing about the account", async () => {
    const s = switcher();
    for (const adminRights of [true, false]) {
      const out = await send(s, { adminRights }, SEEDED);
      expect(out.status).toBe(403);
      expect(isDemoBlocked(out.status, out.body)).toBe(true);
      expect(Object.keys(out.body).sort()).toEqual(["code", "demo", "error"]);
    }
  });

  test("the account is the session's: no field of the request can name another", async () => {
    const s = switcher();
    const refused: unknown[] = [
      {},
      { adminRights: "true" },
      { adminRights: 1 },
      { adminRights: null },
      { adminRights: true, userId: SEEDED },
      { adminRights: true, id: SEEDED },
      { adminRights: true, email: "sara@demo.firstline.local" },
      { adminRights: true, visitor: "A".repeat(22) },
      { adminRights: true, role: "admin" },
      { adminRights: true, accountType: CLINICIAN },
      { userId: SEEDED },
      null,
      [true],
      true,
      "{oops",
      "",
    ];
    for (const body of refused) {
      const out = await send(s, body);
      expect(`${JSON.stringify(body)}: ${out.status}`).toBe(`${JSON.stringify(body)}: 400`);
    }
    expect(s.calls).toEqual([]);
  });

  test("the route takes the account from the session and passes nothing else on", () => {
    const source = readFileSync(join(import.meta.dir, "..", "..", "app", "api", "demo", "me", "route.ts"), "utf8");
    expect(source).toContain("userId: session?.userId ?? null,");
    expect(source).toContain("verifySessionFromRequest(request)");
    // The request's address and its search part are never read.
    expect(source).not.toContain("nextUrl");
    expect(source).not.toContain("searchParams");
    expect(source).not.toContain("params");
  });
});
