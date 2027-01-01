// apps/web/lib/notifications/serverFixes.test.ts
// Server-side notification fixes (docs/features/notification-taps/plan.md, Phase 1), with a
// stand-in database:
// - POST /api/admin/POST/notifications writes a user_notifications row per person and counts
//   it as unread, like every other sender (before, nobody saw these notices).
// - Profile change notices count as unread.
// - "A request for anesthesia reached nobody" pushes data.type case_list like its siblings.
import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

const ADMIN = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000a1",
  email: "admin@example.test",
  accountType: CLINICIAN,
  isAdmin: true,
  doctorSpecialty: [],
};
const U1 = "aaaaaaaa-0000-4000-8000-0000000000b1";
const U2 = "aaaaaaaa-0000-4000-8000-0000000000b2";
const NOTICE = "aaaaaaaa-0000-4000-8000-0000000000c1";

let current: unknown = ADMIN;
const fake = routeDb({
  answer: (table) => {
    if (table === "query:admins") return [{ userId: U1 }, { userId: U2 }];
    if (table === "query:users") return [{ email: "x@example.test", firstName: "X", lastName: "Y" }];
    return [];
  },
  answerWrite: (w) => (w.op === "insert" && w.table === "notifications" ? [{ id: NOTICE }] : []),
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

const realError = console.error;
const realLog = console.log;
afterAll(() => {
  console.error = realError;
  console.log = realLog;
  fake.handOver();
  dal.handOver();
});
beforeEach(() => {
  current = ADMIN;
  fake.reset();
  console.error = () => {};
  console.log = () => {};
});

const inserted = (table: string) =>
  fake.writes.filter((w) => w.op === "insert" && w.table === table).flatMap((w) => w.values as Record<string, unknown>[]);

async function adminPost(body: unknown) {
  const { NextRequest } = await import("next/server");
  const mod = await import("@/app/api/admin/POST/notifications/route");
  const req = new NextRequest("http://localhost:3456/api/admin/POST/notifications", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
  const res: Response = await mod.POST(req);
  return res.status;
}

describe("POST /api/admin/POST/notifications", () => {
  test("each recipient gets a row in their list and one more unread, once", async () => {
    expect(await adminPost({ message: "Hello", recipients: [U1, U2, U1] })).toBe(201);
    expect(inserted("notification_recipients").map((r) => r.userId)).toEqual([U1, U2]);
    expect(inserted("user_notifications")).toEqual([
      { notificationId: NOTICE, userId: U1, read: false },
      { notificationId: NOTICE, userId: U2, read: false },
    ]);
    expect(inserted("user_messages").map((r) => r.userId)).toEqual([U1, U2]);
  });

  test("no recipients: the notice is kept, nobody's list changes", async () => {
    expect(await adminPost({ message: "Hello" })).toBe(201);
    expect(inserted("notifications").length).toBe(1);
    expect(inserted("user_notifications")).toEqual([]);
    expect(inserted("user_messages")).toEqual([]);
  });

  test("not an admin: 403, nothing written", async () => {
    current = { ...ADMIN, isAdmin: false };
    expect(await adminPost({ message: "Hello", recipients: [U1] })).toBe(403);
    expect(fake.writes).toEqual([]);
  });
});

describe("profile change notices", () => {
  test("a request counts as unread for every admin", async () => {
    const { notifyAdminsOfProfileUpdateRequest } = await import("./profileUpdateNotifications");
    await notifyAdminsOfProfileUpdateRequest({
      userId: U1,
      userEmail: "x@example.test",
      userName: "X Y",
      fieldName: "phone",
      requestedValue: "+1 555 0100",
      requestId: NOTICE,
    });
    expect(inserted("user_notifications").map((r) => r.userId).sort()).toEqual([U1, U2].sort());
    expect(inserted("user_messages").map((r) => r.userId).sort()).toEqual([U1, U2].sort());
    expect(inserted("notifications")[0].redirectTo).toBe("/admin?section=profile-update-requests");
  });

  test("an answer counts as unread for the person who asked", async () => {
    const { notifyUserOfProfileUpdateResponse } = await import("./profileUpdateNotifications");
    await notifyUserOfProfileUpdateResponse({
      userId: U1,
      fieldName: "phone",
      requestedValue: "+1 555 0100",
      status: "denied",
      reviewedByName: "Amira",
      requestId: NOTICE,
    });
    expect(inserted("user_messages").map((r) => r.userId)).toEqual([U1]);
    expect(inserted("notifications")[0]).toMatchObject({ type: "profile_update_denied", redirectTo: "/my-profile" });
  });
});

describe("anesthesia: a request that reached nobody", () => {
  test("pushes data.type case_list, with its kind and mission, like its siblings", async () => {
    const { notificationService } = await import("@/lib/NotificationService");
    const spy = spyOn(notificationService, "sendToAdmins").mockResolvedValue({
      notification: {} as never,
      totalCount: 2,
      pushSentCount: 0,
    });
    try {
      const { tellAdminsNobodyWasTold } = await import("@/lib/anesthesia/round2Notices");
      await tellAdminsNobodyWasTold({
        askerId: U1,
        askerName: "X Y",
        initials: "Y.S.",
        missionName: "Gaza Spring",
        missionId: "m-1",
        patientId: U2,
        requestId: NOTICE,
      });
      const sent = spy.mock.calls[0][0];
      expect(sent.pushData).toEqual({ type: "case_list", kind: "request_nobody_told", missionId: "m-1" });
      expect(sent.redirectTo).toBe("/my-cases");
      expect(sent.category).toBe("case_list");
    } finally {
      spy.mockRestore();
    }
  });
});
