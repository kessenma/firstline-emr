// GET /api/admin-signup/pending-users answers, per admin-created account, the follow-up emails
// already sent (table user_follow_up_emails, written by POST /api/admin-signup/send-follow-up),
// so the "Follow-up Emails" column of the admin-created users table shows them.
//
// No database: "@/db" is a recorder answering two pending accounts and their follow-ups.

import { afterAll, describe, expect, mock, test } from "bun:test";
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
const NORA = "aaaaaaaa-0000-4000-8000-0000000000d1";
const SAMI = "aaaaaaaa-0000-4000-8000-0000000000d2";

const fake = routeDb({
  answer(table) {
    if (table === "users") {
      return [
        { id: NORA, firstName: "Nora", lastName: "H", email: "nora@example.test", accountType: CLINICIAN },
        { id: SAMI, firstName: "Sami", lastName: "K", email: "sami@example.test", accountType: CLINICIAN },
      ];
    }
    if (table === "user_follow_up_emails") {
      return [
        { userId: NORA, sentByAdminId: ADMIN.userId, sentByAdminEmail: ADMIN.email, sentByAdminName: "Amira A", sentAt: new Date("2026-12-01T10:00:00Z"), emailType: "follow-up" },
        { userId: NORA, sentByAdminId: ADMIN.userId, sentByAdminEmail: ADMIN.email, sentByAdminName: "Amira A", sentAt: new Date("2026-12-03T10:00:00Z"), emailType: "reminder" },
      ];
    }
    return [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => ADMIN);
mock.module("@/lib/dal", () => dal.module);

afterAll(() => {
  fake.handOver();
  dal.handOver();
});

describe("pending admin-created users", () => {
  test("each account carries its follow-up emails, oldest first", async () => {
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/api/admin-signup/pending-users/route");
    const res = await GET(new NextRequest("http://localhost:3456/api/admin-signup/pending-users"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { pendingUsers: Record<string, any>[] };
    const nora = body.pendingUsers.find((u) => u.id === NORA)!;
    const sami = body.pendingUsers.find((u) => u.id === SAMI)!;
    expect(nora.followUpEmails).toEqual([
      { sentBy: { adminId: ADMIN.userId, adminEmail: ADMIN.email, adminName: "Amira A" }, sentAt: "2026-12-01T10:00:00.000Z", emailType: "follow-up" },
      { sentBy: { adminId: ADMIN.userId, adminEmail: ADMIN.email, adminName: "Amira A" }, sentAt: "2026-12-03T10:00:00.000Z", emailType: "reminder" },
    ]);
    expect(sami.followUpEmails).toEqual([]);
    const followUpRead = fake.reads.find((r) => r.table === "user_follow_up_emails");
    expect(followUpRead?.params).toEqual(expect.arrayContaining([NORA, SAMI]));
  });
});
