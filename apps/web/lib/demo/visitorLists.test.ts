// apps/web/lib/demo/visitorLists.test.ts
//
// Lists of people leave other demo visitors' own accounts out (docs/features/demo-per-visitor.md).
// The rule itself runs against a database in visitors.db.test.ts; this file keeps the routes
// that list people on it, so a route rewritten later doesn't drop it unnoticed.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_TEMPLATE_EMAILS, isOtherDemoVisitor } from "@firstline/shared/demo";
import { DEMO_ADMIN_KEY, DEMO_DOCTOR_KEY, DEMO_DOMAIN } from "./seed";

const WEB = join(import.meta.dir, "..", "..");

const ROUTES: Record<string, string> = {
  "app/api/users/directory/route.ts": "notAnotherVisitor(session.userId)",
  "app/api/users/search/route.ts": "notAnotherVisitor(session.userId)",
  "app/api/admin/GET/existing-users/route.ts": "notAnotherVisitor(session.userId)",
  "app/api/admin/GET/search-users/route.ts": "notAnotherVisitor(session.userId)",
  "app/api/admin/profile-update-requests/route.ts":
    "notAnotherVisitorsRow(userProfileUpdateRequests.userId, session.userId)",
  "app/api/patient/care-team/route.ts": "hiddenFromDemoViewer(",
};

describe("lists of people on a demo", () => {
  test("each listing route applies the rule", () => {
    for (const [file, call] of Object.entries(ROUTES)) {
      expect(`${file}: ${readFileSync(join(WEB, file), "utf8").includes(call)}`).toBe(`${file}: true`);
    }
  });

  test("the clients' list of seeded accounts copied for visitors matches the seed", () => {
    expect(DEMO_TEMPLATE_EMAILS).toEqual({
      admin: `${DEMO_ADMIN_KEY}@${DEMO_DOMAIN}`,
      doctor: `${DEMO_DOCTOR_KEY}@${DEMO_DOMAIN}`,
    });
  });

  test("the e-mail rule: other visitors out, the viewer and every other account in", () => {
    const mine = { userId: "u1", email: "admin-1@visitor.demo.firstline.local" };
    const theirs = { userId: "u2", email: "admin-2@visitor.demo.firstline.local" };
    const seeded = { userId: "u3", email: "sara@demo.firstline.local" };
    expect(isOtherDemoVisitor(mine, "u1")).toBe(false);
    expect(isOtherDemoVisitor(theirs, "u1")).toBe(true);
    expect(isOtherDemoVisitor(seeded, "u1")).toBe(false);
    expect(isOtherDemoVisitor({ id: "u2", email: theirs.email }, "u1")).toBe(true);
    // No viewer known: no visitor account is shown.
    expect(isOtherDemoVisitor(mine, null)).toBe(true);
    expect(isOtherDemoVisitor({ userId: "u4", email: null }, "u1")).toBe(false);
  });
});
