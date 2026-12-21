// Re-approving a denied account (Kyle's answer): within DENIAL_RESTORE_DAYS of the denial the
// care teams, patient conversations and staff conversations the denial removed come back, read
// from what the denial logged; later nothing does, and the log says so. Sessions and push
// devices are not restored. Also: the denial now logs exactly what it removed.
//
// No database: "@/db" is a recording stand-in (lib/testing/routeDb.ts).

import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import axios from "axios";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb, type RecordedWrite } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { DENIAL_RESTORE_DAYS, profileLogLines, type ProfileLogEntry } from "@firstline/shared/user";

const ADMIN = { isAuth: true, userId: "aaaaaaaa-0000-4000-8000-0000000000a1", email: "admin@example.test", accountType: "Triage", isAdmin: true, doctorSpecialty: [] };
const DENIED = "bbbbbbbb-0000-4000-8000-0000000000b1";
const PENDING = "bbbbbbbb-0000-4000-8000-0000000000b2";
const PATIENT = "11111111-1111-4111-8111-1111111111c1";
const PATIENT_2 = "11111111-1111-4111-8111-1111111111c2";
const CARE_ROW = "22222222-2222-4222-8222-2222222222d1";
const CARE_ROW_2 = "22222222-2222-4222-8222-2222222222d2";
const TG_THREAD = "33333333-3333-4333-8333-3333333333e1";
const TG_GONE = "33333333-3333-4333-8333-3333333333e2";
const STAFF_ROW = "44444444-4444-4444-8444-4444444444f1";
const STAFF_THREAD = "55555555-5555-4555-8555-5555555555f2";
const DAY = 24 * 60 * 60 * 1000;

let current: unknown = ADMIN;
let deniedAt = new Date(Date.now() - 2 * DAY);
let leadTaken = false;

const denialLog = () => ({
  changes: [
    {
      field: "authorized",
      oldValue: true,
      newValue: false,
      removed: {
        at: deniedAt.toISOString(),
        careTeamRows: [
          { id: CARE_ROW, patientId: PATIENT, isLead: true },
          { id: CARE_ROW_2, patientId: PATIENT_2, isLead: false },
        ],
        patientThreadRows: [{ threadId: TG_THREAD, joinedAt: "2026-11-01T00:00:00.000Z" }, { threadId: TG_GONE, joinedAt: null }],
        patientThreadsListedIn: [TG_THREAD],
        staffThreadRows: [{ id: STAFF_ROW, threadId: STAFF_THREAD }],
      },
    },
    { field: "careTeams", oldValue: [PATIENT, PATIENT_2], newValue: [] },
  ],
});

const fake = routeDb({
  answer(table, params) {
    if (table === "users") {
      return [
        { id: DENIED, authorized: false, denialDate: deniedAt },
        { id: PENDING, authorized: null, denialDate: null },
      ].filter((u) => params.includes(u.id));
    }
    if (table === "user_profile_logs") return params.includes(DENIED) ? [denialLog()] : [];
    if (table === "patient_care_team") return leadTaken ? [{ id: "someone-else" }] : [];
    if (table === "telegram_threads") return [{ id: TG_THREAD }]; // TG_GONE was deleted since
    return [];
  },
  answerWrite: (w: RecordedWrite) => {
    if (w.table === "patient_care_team" && w.op === "update") {
      const row = [CARE_ROW, CARE_ROW_2].find((id) => w.params.includes(id));
      return row === CARE_ROW ? [{ patientId: PATIENT }] : row === CARE_ROW_2 ? [{ patientId: PATIENT_2 }] : [];
    }
    if (w.table === "internal_message_thread_participants" && w.op === "update") return [{ threadId: STAFF_THREAD }];
    return [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

const realPost = axios.post;
const realConsole = { log: console.log, warn: console.warn, error: console.error };
beforeAll(() => {
  (axios as any).post = async () => ({ data: {} });
  console.log = () => {};
  console.warn = () => {};
  console.error = () => {};
});
afterAll(() => {
  (axios as any).post = realPost;
  Object.assign(console, realConsole);
  fake.handOver();
  dal.handOver();
});
beforeEach(() => {
  fake.reset();
  current = ADMIN;
  deniedAt = new Date(Date.now() - 2 * DAY);
  leadTaken = false;
});

const writesTo = (op: string, table: string) => fake.writes.filter((w) => w.op === op && w.table === table);

async function post(route: string, body: unknown): Promise<Response> {
  const mod = await import(`@/app/api/admin/POST/${route}/route`);
  const { NextRequest } = await import("next/server");
  return mod.POST(
    new NextRequest(`http://localhost:3456/api/admin/POST/${route}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

type LogRow = { userId: string; changedBy: string; changes: Array<{ field: string; oldValue: unknown; newValue: unknown; decision?: string }> };
const logRows = (): LogRow[] => writesTo("insert", "user_profile_logs").flatMap((w) => w.values as LogRow[]);

describe("re-approving within the window puts memberships back", () => {
  for (const route of ["re-approve-users", "approve-users"]) {
    test(`${route}: care teams, patient and staff conversations come back; logged`, async () => {
      const res = await post(route, { userIds: [DENIED] });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.restored[DENIED]).toEqual({
        careTeams: [PATIENT, PATIENT_2],
        patientConversations: [TG_THREAD],
        staffConversations: [STAFF_THREAD],
      });

      // Approved, denial date cleared.
      const [userUpdate] = writesTo("update", "users");
      expect(userUpdate.values).toMatchObject({ authorized: true, denialDate: null });

      // Care-team rows: only the denial's own rows, still removed at the denial's moment.
      const care = writesTo("update", "patient_care_team");
      expect(care).toHaveLength(2);
      expect((care[0].values as Record<string, unknown>).removedAt).toBeNull();
      expect(care[0].params).toContain(CARE_ROW);
      expect(care[0].params).toContain(deniedAt.toISOString());
      expect(care[0].params).toContain(DENIED);

      // The deleted patient-conversation row comes back for the thread that still exists only.
      const [tg] = writesTo("insert", "telegram_thread_participants");
      expect(tg.values).toEqual([{ threadId: TG_THREAD, userId: DENIED, joinedAt: new Date("2026-11-01T00:00:00.000Z") }]);
      expect(writesTo("update", "telegram_threads")[0].params).toContain(TG_THREAD);

      // Staff threads: the rows the denial marked as left at that moment.
      const [staff] = writesTo("update", "internal_message_thread_participants");
      expect((staff.values as Record<string, unknown>).leftAt).toBeNull();
      expect(staff.params).toContain(STAFF_ROW);
      expect(staff.params).toContain(deniedAt.toISOString());

      // Not restored: sessions and push devices (nothing written there).
      expect(writesTo("insert", "push_devices")).toEqual([]);

      // One log row, read back as people see it.
      const [log] = logRows().filter((r) => r.changes.some((c) => c.field === "authorized"));
      expect(log.userId).toBe(DENIED);
      expect(log.changedBy).toBe(ADMIN.userId);
      expect(
        profileLogLines({ id: "x", changedAt: new Date(), changedByName: "Ada Admin", isAdminAction: true, ...log } as unknown as ProfileLogEntry),
      ).toEqual([
        "Account approved again by Ada Admin",
        "Put back on 2 care teams",
        "Put back in 1 patient conversation",
        "Put back in 1 staff conversation",
      ]);
    });
  }

  test("a restored lead stays lead only while the patient has no other lead", async () => {
    leadTaken = true;
    await post("re-approve-users", { userIds: [DENIED] });
    const [first] = writesTo("update", "patient_care_team");
    expect((first.values as Record<string, unknown>).isLead).toBe(false);
  });

  test(`after ${DENIAL_RESTORE_DAYS} days nothing comes back, and the log says so`, async () => {
    deniedAt = new Date(Date.now() - (DENIAL_RESTORE_DAYS + 1) * DAY);
    const res = await post("re-approve-users", { userIds: [DENIED] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.restored).toEqual({});
    expect(body.tooLateToRestore).toEqual([DENIED]);
    expect(writesTo("update", "users")).toHaveLength(1);
    for (const table of ["patient_care_team", "telegram_threads", "internal_message_thread_participants"]) {
      expect(writesTo("update", table)).toEqual([]);
    }
    expect(writesTo("insert", "telegram_thread_participants")).toEqual([]);
    const [log] = logRows();
    expect(log.changes.map((c) => c.decision ?? c.field)).toEqual(["authorized", "notRestored"]);
  });

  test("a pending sign-up is approved without reading any denial", async () => {
    const res = await post("re-approve-users", { userIds: [PENDING] });
    expect(res.status).toBe(200);
    expect(fake.reads.some((r) => r.table === "user_profile_logs")).toBe(false);
    expect(writesTo("update", "patient_care_team")).toEqual([]);
    const [log] = logRows();
    expect(log.changes).toEqual([{ field: "authorized", oldValue: null, newValue: true }]);
  });

  test("only admins re-approve", async () => {
    current = { ...ADMIN, isAdmin: false };
    expect((await post("re-approve-users", { userIds: [DENIED] })).status).toBe(403);
    expect(fake.writes).toEqual([]);
  });
});

describe("the denial logs exactly what it removed", () => {
  test("care-team rows, patient-conversation rows and lists, staff-conversation rows", async () => {
    const res = await post("deny-existing-users", { userIds: [DENIED] });
    expect(res.status).toBe(200);
    const [log] = logRows();
    const authorized = log.changes.find((c) => c.field === "authorized") as { removed?: Record<string, unknown> };
    expect(authorized.removed).toBeDefined();
    expect(Object.keys(authorized.removed!).sort()).toEqual(
      ["at", "careTeamRows", "patientThreadRows", "patientThreadsListedIn", "staffThreadRows"].sort(),
    );
    // The moment recorded is the one written on the account (users.denial_date).
    const set = writesTo("update", "users")[0].values as Record<string, unknown>;
    expect(authorized.removed!.at).toBe((set.denialDate as Date).toISOString());
    expect(log.changes.map((c) => c.field)).toEqual([
      "authorized",
      "careTeams",
      "patientConversations",
      "staffConversations",
    ]);
  });
});
