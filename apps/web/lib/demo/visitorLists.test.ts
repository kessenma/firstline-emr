// apps/web/lib/demo/visitorLists.test.ts
//
// Lists of people leave other demo visitors' own accounts out (docs/features/demo-per-visitor.md).
// The rule itself runs against a database in visitors.db.test.ts; this file keeps the routes
// that list people on it, so a route rewritten later doesn't drop it unnoticed.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEMO_TEMPLATE_EMAILS, isOtherDemoVisitor } from "@firstline/shared/demo";
import { DEMO_KINDS, DEMO_ROLES } from "./info";
import { DEMO_ADMIN_KEY, DEMO_ANESTHESIA_KEY, DEMO_DOCTOR_KEY, DEMO_DOMAIN } from "./seed";
import { templateAccountEmail } from "./visitors";

const WEB = join(import.meta.dir, "..", "..");

const ROUTES: Record<string, string> = {
  "app/api/users/directory/route.ts": "notAnotherVisitor(session.userId)",
  "app/api/users/search/route.ts": "notAnotherVisitor(session.userId)",
  "app/api/admin/GET/existing-users/route.ts": "notAnotherVisitor(session.userId)",
  "app/api/admin/GET/denied-users/route.ts": "notAnotherVisitor(session.userId)",
  "app/api/admin/GET/search-users/route.ts": "notAnotherVisitor(session.userId)",
  "app/api/admin/profile-update-requests/route.ts":
    "notAnotherVisitorsRow(userProfileUpdateRequests.userId, session.userId)",
  "app/api/patient/care-team/route.ts": "hiddenFromDemoViewer(",
  "app/api/admin/GET/existing-admins/route.ts": "demoVisitorFilter(session.userId)",
  "app/api/admin/GET/admin-mgmt-search/route.ts": "demoVisitorFilter(session.userId)",
  "app/api/admin/GET/mission-members/route.ts": "demoVisitorFilter(session.userId)",
  "app/api/missions/[missionId]/members/route.ts": "demoVisitorFilter(session.userId)",
  // The team of a mission's Anesthesia settings page.
  "lib/anesthesia-settings/team.ts": "await demoVisitorFilter(session.userId)",
  "app/api/admin/GET/mission-requests/route.ts":
    "demoVisitorRowFilter(missionRequests.userId, session.userId)",
  // Counts and logs that name or count people: specialty statistics and the call log.
  "app/api/admin/GET/doctor-specialty-breakdown/route.ts": "readDoctorSpecialtyCounts(session.userId)",
  "app/api/admin/GET/statistics/doctor-specialty-spread/route.ts": "readDoctorSpecialtyCounts(session.userId)",
  "lib/admin/statisticsSummary.ts": "await demoVisitorFilter(viewer.userId)",
  "lib/admin/doctorSpecialtyCounts.ts": "await demoVisitorFilter(viewerId)",
  "app/api/admin/GET/call-logs/route.ts": "readCallLog(session.userId,",
  "lib/admin/callLog.ts": "await demoCallFilter(viewerId)",
};

/**
 * Routes that act on one person, request, place or look by id: on a demo another visitor's own
 * account answers like a missing record (lib/demo/visitorTargets.ts). The count is how many
 * times the file must call it (once per handler that takes an id).
 */
const BY_ID: Record<string, [call: string, times: number]> = {
  "app/api/admin/POST/approve-users/route.ts": ["namesAnotherVisitor(session.userId, userIds)", 1],
  "app/api/admin/POST/re-approve-users/route.ts": ["namesAnotherVisitor(session.userId, userIds)", 1],
  "app/api/admin/POST/deny-users/route.ts": ["namesAnotherVisitor(session.userId, userIds)", 1],
  "app/api/admin/POST/assign-mission-members/route.ts": ["namesAnotherVisitor(session.userId, userIds)", 1],
  "app/api/admin/POST/review-mission-request/route.ts": ["isAnotherVisitorsAccount(session.userId, missionRequest.userId)", 1],
  "app/api/admin/profile-update-requests/[requestId]/route.ts": ["await isAnotherVisitors", 2],
  "app/api/admin/get-medical-license/route.ts": ["isAnotherVisitorsAccount(session.userId, userId)", 1],
  "app/api/user/[id]/route.ts": ["isAnotherVisitorsAccount(session.userId, userId)", 2],
  "app/api/user-profile-logs/[userId]/route.ts": ["isAnotherVisitorsAccount(session.userId, userId)", 1],
  "app/api/calls/user/[userId]/route.ts": ["isAnotherVisitorsAccount(session.userId, userId)", 1],
  "app/api/notifications/unread-count/[userId]/route.ts": ["isAnotherVisitorsAccount(session.userId, userId)", 1],
  "app/api/patient/care-team/route.ts": ["isAnotherVisitorsAccount(session.userId, ", 3],
  "app/api/admin/GET/user-notifications/route.ts": ["demoVisitorRowFilter(userNotifications.userId, session.userId)", 1],
  "app/api/admin/POST/end-chart-look/route.ts": ["isAnotherVisitorsRow(", 1],
  "app/api/admin/GET/chart-access/route.ts": ["demoVisitorRowFilter(chartAccessLog.userId, session.userId)", 1],
  "app/api/admin/GET/chart-looks/route.ts": ["demoVisitorRowFilter(chartAccessGrants.userId, session.userId)", 1],
};

describe("lists of people on a demo", () => {
  test("each listing route applies the rule", () => {
    for (const [file, call] of Object.entries(ROUTES)) {
      expect(`${file}: ${readFileSync(join(WEB, file), "utf8").includes(call)}`).toBe(`${file}: true`);
    }
  });

  test("each route that takes an id answers another visitor's like a missing one", () => {
    for (const [file, [call, times]] of Object.entries(BY_ID)) {
      const found = readFileSync(join(WEB, file), "utf8").split(call).length - 1;
      expect(`${file}: ${found}`).toBe(`${file}: ${times}`);
    }
  });

  test("the clients' list of seeded accounts copied for visitors matches the seed", () => {
    expect(DEMO_TEMPLATE_EMAILS).toEqual({
      admin: `${DEMO_ADMIN_KEY}@${DEMO_DOMAIN}`,
      doctor: `${DEMO_DOCTOR_KEY}@${DEMO_DOMAIN}`,
      triage: `${DEMO_ADMIN_KEY}@${DEMO_DOMAIN}`,
      anesthesia: `${DEMO_ANESTHESIA_KEY}@${DEMO_DOMAIN}`,
    });
    // Every word a visitor's copy can be made for has its seeded account in that list.
    for (const role of [...DEMO_ROLES, ...DEMO_KINDS.map((kind) => kind.role)]) {
      expect(`${role}: ${DEMO_TEMPLATE_EMAILS[role]}`).toBe(
        `${role}: ${templateAccountEmail(role)}`,
      );
    }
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
