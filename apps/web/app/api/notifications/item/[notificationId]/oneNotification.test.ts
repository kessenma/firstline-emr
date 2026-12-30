// apps/web/app/api/notifications/item/[notificationId]/oneNotification.test.ts
// GET /api/notifications/item/[notificationId] with a stand-in database that holds one
// notice of the doctor's and one of someone else's: the caller's own notice comes back in the
// list's shape; another person's and an unknown one both answer 404 (never 403); signed out
// answers 401. Also: the list itself carries `category`.
import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";

const DOCTOR = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000d1",
  email: "doctor@example.test",
  accountType: CLINICIAN,
  isAdmin: false,
  doctorSpecialty: [],
};
const OTHER = "aaaaaaaa-0000-4000-8000-0000000000e2";
const MINE = "aaaaaaaa-0000-4000-8000-0000000000f3";
const THEIRS = "aaaaaaaa-0000-4000-8000-0000000000f4";
const UNKNOWN = "aaaaaaaa-0000-4000-8000-0000000000f5";
const created = new Date("2026-12-30T10:00:00Z");

/** Rows of user_notifications joined with notifications: [owner, notification id]. */
const ROWS: [string, string][] = [
  [DOCTOR.userId, MINE],
  [OTHER, THEIRS],
];
const row = (owner: string, id: string) => ({
  id: `un-${id}`,
  read: false,
  readAt: null,
  dismissed: false,
  dismissedAt: null,
  createdAt: created,
  notificationId: id,
  message: `A notice for ${owner}`,
  type: "patient_update",
  patientId: null,
  redirectTo: "/my-cases",
  sourceId: null,
  category: "case_list",
  notificationCreatedAt: created,
});

let current: unknown = DOCTOR;
const fake = routeDb({
  answer: (table, params) => {
    if (table !== "user_notifications") return [];
    // The single read filters by owner and notice; the list by owner only.
    return ROWS.filter(([owner, id]) => params.includes(owner) && (params.length === 1 || params.includes(id))).map(
      ([owner, id]) => row(owner, id),
    );
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

afterAll(() => {
  fake.handOver();
  dal.handOver();
});
beforeEach(() => {
  current = DOCTOR;
  fake.reset();
});

async function getOne(id: string) {
  const { NextRequest } = await import("next/server");
  const mod = await import("@/app/api/notifications/item/[notificationId]/route");
  const req = new NextRequest(`http://localhost:3456/api/notifications/item/${id}`, {
    headers: { authorization: "Bearer made-up" },
  });
  const res: Response = await mod.GET(req, { params: Promise.resolve({ notificationId: id }) });
  return { status: res.status, body: (await res.json()) as any };
}

describe("GET /api/notifications/item/[notificationId]", () => {
  test("own notice: 200, in the list's shape, category included", async () => {
    const r = await getOne(MINE);
    expect(r.status).toBe(200);
    expect(r.body.notification).toMatchObject({
      _id: MINE,
      notificationId: MINE,
      id: `un-${MINE}`,
      type: "patient_update",
      redirectTo: "/my-cases",
      category: "case_list",
      read: false,
    });
    // The read asked for the caller's own row of that notice.
    expect(fake.reads.flatMap((x) => x.params)).toEqual(expect.arrayContaining([DOCTOR.userId, MINE]));
  });

  test("the same shape as one item of the list", async () => {
    const { getUserNotifications } = await import("@/utils/notifications");
    const [fromList] = await getUserNotifications(DOCTOR.userId);
    const one = (await getOne(MINE)).body.notification;
    expect(Object.keys(one).sort()).toEqual(Object.keys(fromList).sort());
    expect(fromList.category).toBe("case_list");
  });

  test("another person's notice: 404, like an unknown one", async () => {
    const theirs = await getOne(THEIRS);
    const unknown = await getOne(UNKNOWN);
    expect(theirs.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(theirs.body).toEqual(unknown.body);
  });

  test("not an id: 404, nothing read", async () => {
    expect((await getOne("not-an-id")).status).toBe(404);
    expect(fake.reads).toEqual([]);
  });

  test("signed out: 401, nothing read", async () => {
    current = null;
    expect((await getOne(MINE)).status).toBe(401);
    expect(fake.reads).toEqual([]);
  });
});
