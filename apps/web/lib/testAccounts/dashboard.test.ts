// apps/web/lib/testAccounts/dashboard.test.ts
//
// The admin dashboard's "remove this set" form (dashboard.ts), without a database: the order
// of its checks, and what the browser is sent back with. The removal itself and its log row
// are in sets.db.test.ts.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { TestAccountsRefusal } from "./create";
import { dashboardOtherMethod, dashboardRemoveRoute, testingAddress, type DashboardDeps } from "./dashboard";
import { TEST_ACCOUNTS_ADMIN_REMOVE_PATH } from "./paths";

const WEB = join(import.meta.dir, "..", "..");
const OWN = "https://test.emr.example.org";
const ADMIN = { userId: "11111111-1111-4111-8111-111111111111", isAdmin: true };

function form(fields: Record<string, string>, headers: Record<string, string> = { origin: OWN }): Request {
  return new Request(`${OWN}${TEST_ACCOUNTS_ADMIN_REMOVE_PATH}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams(fields).toString(),
  });
}

/** Deps whose database records what the removal was asked for, and answers as told. */
function deps(over: Partial<DashboardDeps> & { asked?: unknown[]; fail?: TestAccountsRefusal } = {}): Partial<DashboardDeps> {
  const asked = over.asked ?? [];
  const tx = {
    execute: async () => ({ rows: [] }),
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ firstName: "Amira", lastName: "Haddad" }] }) }) }),
  };
  return {
    on: () => true,
    noRoute: async () => new Response("not found page", { status: 404 }),
    session: async () => ADMIN,
    origin: () => OWN,
    now: () => new Date("2026-12-14T12:00:00.000Z"),
    deleteFile: async () => true,
    db: async () =>
      ({
        transaction: async () => {
          asked.push("removal");
          if (over.fail) throw over.fail;
          void tx;
          return { labels: ["run-1"], skipped: [], accounts: 2, patients: 0, rows: {}, fileKeys: [] };
        },
      }) as never,
    ...over,
  };
}

const where = (answer: Response) => `${answer.status} ${answer.headers.get("location")}`;

describe("the dashboard's remove form", () => {
  test("off: every method answers as an address without a route, before the session is read", async () => {
    let sessions = 0;
    const off = deps({ on: () => false, session: async () => (sessions++, ADMIN) });
    for (const answer of [await dashboardRemoveRoute(form({ label: "run-1" }), off), await dashboardOtherMethod(new Request(`${OWN}${TEST_ACCOUNTS_ADMIN_REMOVE_PATH}`), off)]) {
      expect(answer.status).toBe(404);
      expect(await answer.text()).toBe("not found page");
    }
    expect(sessions).toBe(0);
  });

  test("the route file declares every method, and the stand-in address has no route", () => {
    const text = readFileSync(join(WEB, "app", "api", "admin", "test-accounts", "remove", "route.ts"), "utf8");
    for (const method of ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      expect(`${method}: ${new RegExp(`export function ${method}\\b`).test(text)}`).toBe(`${method}: true`);
    }
    expect(existsSync(join(WEB, "app", "api", "admin", "no-such-route"))).toBe(false);
  });

  test("on: only a signed-in admin, and only a form from this server's own pages", async () => {
    const asked: unknown[] = [];
    // Signed out 401, signed in but not an admin 403: the rule of every admin route (lib/org/http.ts).
    expect((await dashboardRemoveRoute(form({ label: "run-1" }), deps({ asked, session: async () => null }))).status).toBe(401);
    expect((await dashboardRemoveRoute(form({ label: "run-1" }), deps({ asked, session: async () => ({ ...ADMIN, isAdmin: false }) }))).status).toBe(403);
    for (const headers of [{}, { origin: "https://elsewhere.example.org" }, { origin: "null" }, { referer: `${OWN}/admin` }]) {
      const answer = await dashboardRemoveRoute(form({ label: "run-1" }, headers), deps({ asked }));
      expect(`${JSON.stringify(headers)}: ${answer.status}`).toBe(`${JSON.stringify(headers)}: 403`);
    }
    expect(asked).toEqual([]);
    expect((await dashboardOtherMethod(new Request(`${OWN}${TEST_ACCOUNTS_ADMIN_REMOVE_PATH}`), deps())).status).toBe(405);
  });

  test("one's own set: removed, and the browser goes back to the section", async () => {
    const asked: unknown[] = [];
    const answer = await dashboardRemoveRoute(form({ label: "run-1" }), deps({ asked }));
    expect(where(answer)).toBe("303 /admin?testing=removed&set=run-1");
    expect(asked).toEqual(["removal"]);
  });

  test("someone else's set: the label typed again, or nothing is asked of the database", async () => {
    const asked: unknown[] = [];
    for (const fields of [{ label: "his-1", others: "yes" }, { label: "his-1", others: "yes", confirm: "his-2" }, { label: "his-1", others: "yes", confirm: "" }]) {
      expect(where(await dashboardRemoveRoute(form(fields), deps({ asked })))).toBe("303 /admin?testing=confirm&set=his-1");
    }
    expect(asked).toEqual([]);
    expect(where(await dashboardRemoveRoute(form({ label: "his-1", others: "yes", confirm: " his-1 " }), deps({ asked })))).toBe("303 /admin?testing=removed&set=his-1");
    expect(asked).toEqual(["removal"]);
  });

  test("refusals come back as a code, never as text from the request", async () => {
    const notYours = new TestAccountsRefusal(403, 'The set "his-1" was made by Omar Said (key ci), not by you. Ask them first, or remove it anyway with --others.');
    expect(where(await dashboardRemoveRoute(form({ label: "his-1" }), deps({ fail: notYours })))).toBe("303 /admin?testing=not-yours&set=his-1");
    expect(where(await dashboardRemoveRoute(form({ label: "gone-1" }), deps({ fail: new TestAccountsRefusal(404, "No set") })))).toBe("303 /admin?testing=gone&set=gone-1");
    expect(where(await dashboardRemoveRoute(form({ label: "run-1" }), deps({ fail: new TestAccountsRefusal(403, "A test account can't remove test accounts.") })))).toBe(
      "303 /admin?testing=refused&set=run-1",
    );
    for (const label of ["Not A Label", "", "<script>", "a".repeat(40)]) {
      expect(where(await dashboardRemoveRoute(form({ label }), deps()))).toBe("303 /admin?testing=refused");
    }
    expect(testingAddress()).toBe("/admin?testing=open");
  });
});
