// Account type and specialty changes (edge audit Phase 6): an admin changes them directly,
// anyone else sends a request an admin approves or declines, and every change and decision is
// written to the person's profile log in the same transaction as the change.
//
// Routes: PATCH /api/user/[id], POST/GET /api/profile-update-requests,
// PATCH /api/admin/profile-update-requests/[requestId]. Real session checks (Bearer tokens),
// a fake database that answers by table name and rolls a transaction back when it throws.
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
// Every session token names an open staff session (lib/sessions/).
import { stopTestSessions, testSessionId } from "@/lib/testing/sessionTokens";
import { randomUUID } from "node:crypto";
import { getTableName } from "drizzle-orm";
import {
  ADMIN_APPROVAL_REQUIRED,
  DOCTOR_NEEDS_A_SPECIALTY,
  LAST_SPECIALTY_MESSAGE,
  PROFILE_REQUEST_STATUSES,
  REQUEST_SUPERSEDED_NOTE,
  REQUEST_WITHDRAWN_NOTE,
  requestOutcome,
} from "@firstline/shared/user";
import { accountTypeEnum } from "@/db/schema/users";
import { profileRequestStatusEnum, requestStatusEnum } from "@/db/schema/userProfileUpdateRequests";
import { DB_ACCOUNT_TYPES } from "@/lib/profile/adminGatedChanges";
import { CLINICIAN, isClinician } from "@firstline/shared/user";
import { DoctorSpecialties } from "@firstline/shared/constants/doctor-specialties";
import { assignOnAFakeDatabase } from "@/lib/specialties/__fixtures__/assignOnAFakeDatabase";

process.env.JWT_SECRET = "test-jwt-secret-for-gated-profile-changes-0123";
process.env.NEXTAUTH_SECRET = "test-nextauth-secret-for-gated-profile-changes";

const NOOR = "aaaaaaaa-1111-4111-8111-111111111111"; // doctor, not an admin
const SAMI = "bbbbbbbb-2222-4222-8222-222222222222"; // triage, not an admin
const ADMIN = "dddddddd-4444-4444-8444-444444444444";

type Row = Record<string, any>;
type Key = "users" | "requests" | "logs";
interface Op {
  op: "insert" | "update";
  table: Key | string;
  tx: number | null;
}

const state = {
  users: [] as Row[],
  requests: [] as Row[],
  logs: [] as Row[],
  ops: [] as Op[],
  failInsertInto: null as Key | null,
  notified: [] as string[],
};

const TABLES: Record<string, Key> = {
  users: "users",
  user_profile_update_requests: "requests",
  user_profile_logs: "logs",
};
const keyOf = (table: unknown): Key => {
  const name = getTableName(table as never);
  const key = TABLES[name];
  if (!key) throw new Error(`fake db: no table ${name}`);
  return key;
};

// The bound values of a drizzle condition (eq/and), without walking into columns or tables.
function boundValues(where: unknown): unknown[] {
  const out: unknown[] = [];
  const seen = new WeakSet<object>();
  const walk = (v: unknown, depth: number) => {
    if (depth > 12 || v === null || typeof v !== "object") return;
    if (seen.has(v as object)) return;
    seen.add(v as object);
    if ((v as object).constructor?.name === "Param") {
      out.push((v as { value: unknown }).value);
      return;
    }
    if ("columnType" in (v as object) || Symbol.for("drizzle:Name") in (v as object)) return;
    for (const k of Object.keys(v as object)) walk((v as Record<string, unknown>)[k], depth + 1);
  };
  walk(where, 0);
  return out;
}
const matches = (row: Row, where: unknown) => {
  const values = Object.values(row);
  return boundValues(where).every((b) => values.includes(b));
};
const copy = (row: Row | undefined) => (row ? structuredClone(row) : undefined);

let txCounter = 0;
let currentTx: number | null = null;

const thenable = <T>(value: T) => ({
  then: (res: (v: undefined) => unknown, rej?: (e: unknown) => unknown) =>
    Promise.resolve(undefined).then(res, rej),
  returning: async () => value,
});

function api() {
  const query = (key: Key) => ({
    findFirst: async (args: { where?: unknown } = {}) =>
      copy(state[key].find((r) => matches(r, args.where))),
    findMany: async (args: { where?: unknown } = {}) =>
      state[key].filter((r) => matches(r, args.where)).map((r) => copy(r)!),
  });
  return {
    query: { users: query("users"), userProfileUpdateRequests: query("requests"), userProfileLogs: query("logs") },
    select: (cols?: Record<string, unknown>) => ({
      from: (table: unknown) => {
        const key = keyOf(table);
        let where: unknown;
        const b: Row = {
          where: (w: unknown) => ((where = w), b),
          limit: () => b,
          orderBy: () => b,
          then: (res: (v: Row[]) => unknown, rej?: (e: unknown) => unknown) =>
            Promise.resolve(
              state[key]
                .filter((r) => matches(r, where))
                .map((r) => (cols ? Object.fromEntries(Object.keys(cols).map((k) => [k, structuredClone(r[k])])) : copy(r)!)),
            ).then(res, rej),
        };
        return b;
      },
    }),
    insert: (table: unknown) => ({
      values: (values: Row) => {
        const key = keyOf(table);
        state.ops.push({ op: "insert", table: key, tx: currentTx });
        if (state.failInsertInto === key) throw new Error(`fake db: insert into ${key} failed`);
        const row: Row = { id: randomUUID(), createdAt: new Date(), updatedAt: new Date(), ...values };
        if (key === "requests") row.requestedAt ??= new Date();
        if (key === "logs") row.changedAt ??= new Date();
        state[key].push(row);
        return thenable([copy(row)]);
      },
    }),
    update: (table: unknown) => ({
      set: (values: Row) => ({
        where: (where: unknown) => {
          const key = keyOf(table);
          state.ops.push({ op: "update", table: key, tx: currentTx });
          const hits = state[key].filter((r) => matches(r, where));
          for (const r of hits) Object.assign(r, values);
          return thenable(hits.map((r) => copy(r)!));
        },
      }),
    }),
  };
}

const fakeDb = {
  ...api(),
  transaction: async <T>(fn: (tx: ReturnType<typeof api>) => Promise<T>): Promise<T> => {
    const snapshot = structuredClone({ users: state.users, requests: state.requests, logs: state.logs });
    currentTx = ++txCounter;
    try {
      return await fn(api());
    } catch (error) {
      state.users = snapshot.users;
      state.requests = snapshot.requests;
      state.logs = snapshot.logs;
      throw error;
    } finally {
      currentTx = null;
    }
  },
};

mock.module("@/db", () => ({ pool: {}, db: fakeDb }));
mock.module("@/db/connection", () => ({ pool: {}, db: fakeDb }));
// Which specialties a person may hold, and the write of the list: the real rules on this fake
// database (lib/specialties/__fixtures__/assignOnAFakeDatabase.ts).
mock.module("@/lib/specialties/assign", () =>
  assignOnAFakeDatabase({
    offered: DoctorSpecialties,
    heldBy: (id) => (state.users.find((user) => user.id === id)?.doctorSpecialty as string[] | undefined) ?? [],
  }),
);
mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
mock.module("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
mock.module("next-auth/next", () => ({ getServerSession: async () => null }));
mock.module("next-auth", () => ({ getServerSession: async () => null }));
mock.module("@/lib/auth", () => ({ authOptions: {} }));
// Only the two request routes import it.
mock.module("@/lib/notifications/profileUpdateNotifications", () => ({
  notifyAdminsOfProfileUpdateRequest: async (p: { requestId: string }) => {
    state.notified.push(`admins:${p.requestId}`);
  },
  notifyUserOfProfileUpdateResponse: async (p: { requestId: string; status: string }) => {
    state.notified.push(`user:${p.requestId}:${p.status}`);
  },
  markProfileUpdateNotificationAsRead: async () => {},
  getUnreadProfileUpdateNotifications: async () => [],
}));

function person(id: string, accountType: string, admin: boolean, extra: Row = {}): Row {
  return {
    id,
    email: `${id.slice(0, 4)}@example.test`,
    firstName: id === ADMIN ? "Ada" : id === NOOR ? "Noor" : "Sami",
    lastName: "Test",
    accountType,
    doctorSpecialty: isClinician(accountType) ? ["Spine"] : [],
    languages: ["English"],
    countries: ["Jordan"],
    gender: "Female",
    dob: null,
    authorized: true,
    tokenVersion: 3,
    admin: admin ? { userId: id } : null,
    ...extra,
  };
}

let patchUser: (id: string, body: unknown, as: string) => Promise<Response>;
let createRequest: (body: unknown, as: string | null) => Promise<Response>;
let listMine: (as: string, status?: string) => Promise<Response>;
let review: (requestId: string, body: unknown, as: string) => Promise<Response>;
let withdraw: (requestId: string, body: unknown, as: string | null) => Promise<Response>;

beforeAll(async () => {
  const { NextRequest } = await import("next/server");
  const { signSessionToken } = await import("@/lib/sessionToken");
  const bearer = (id: string) => signSessionToken({ id, email: `${id}@example.test`, sessionId: testSessionId(id) }, 3);
  const headers = (as: string | null) => ({
    "content-type": "application/json",
    ...(as ? { authorization: `Bearer ${bearer(as)}` } : {}),
  });
  const userRoute = await import("../user/[id]/route");
  const requestsRoute = await import("./route");
  const reviewRoute = await import("../admin/profile-update-requests/[requestId]/route");
  const withdrawRoute = await import("./[requestId]/route");
  withdraw = (requestId, body, as) =>
    withdrawRoute.PATCH(
      new NextRequest(`http://localhost/api/profile-update-requests/${requestId}`, {
        method: "PATCH",
        headers: headers(as),
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ requestId }) },
    );
  patchUser = (id, body, as) =>
    userRoute.PATCH(
      new NextRequest(`http://localhost/api/user/${id}`, { method: "PATCH", headers: headers(as), body: JSON.stringify(body) }),
    );
  createRequest = (body, as) =>
    requestsRoute.POST(
      new NextRequest("http://localhost/api/profile-update-requests", {
        method: "POST",
        headers: headers(as),
        body: JSON.stringify(body),
      }),
    );
  listMine = (as, status) =>
    requestsRoute.GET(
      new NextRequest(`http://localhost/api/profile-update-requests${status ? `?status=${status}` : ""}`, {
        headers: headers(as),
      }),
    );
  review = (requestId, body, as) =>
    reviewRoute.PATCH(
      new NextRequest(`http://localhost/api/admin/profile-update-requests/${requestId}`, {
        method: "PATCH",
        headers: headers(as),
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ requestId }) },
    );
});

beforeEach(() => {
  state.users = [person(NOOR, CLINICIAN, false), person(SAMI, "Triage", false), person(ADMIN, CLINICIAN, true)];
  state.requests = [];
  state.logs = [];
  state.ops = [];
  state.failInsertInto = null;
  state.notified = [];
});

const user = (id: string) => state.users.find((u) => u.id === id)!;

describe("server validation uses the database's values", () => {
  test("account types are the Postgres enum's", () => {
    expect([...DB_ACCOUNT_TYPES]).toEqual([...accountTypeEnum.enumValues]);
  });
});

describe("PATCH /api/user/[id]", () => {
  test("a non-admin can't change their own account type: 403, nothing written", async () => {
    const res = await patchUser(NOOR, { accountType: "Triage", firstName: "N" }, NOOR);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe(ADMIN_APPROVAL_REQUIRED);
    expect(body.fields).toEqual(["accountType"]);
    expect(user(NOOR).accountType).toBe(CLINICIAN);
    expect(user(NOOR).firstName).toBe("Noor");
    expect(state.ops).toEqual([]);
  });

  test("nor add a specialty", async () => {
    const add = await patchUser(NOOR, { doctorSpecialty: ["Spine", "Foot & Ankle"] }, NOOR);
    expect(add.status).toBe(403);
    expect((await add.json()).fields).toEqual(["doctorSpecialty"]);
    // A swap is an addition too.
    const swap = await patchUser(NOOR, { doctorSpecialty: ["Foot & Ankle"] }, NOOR);
    expect(swap.status).toBe(403);
    expect(user(NOOR).doctorSpecialty).toEqual(["Spine"]);
    expect(state.ops).toEqual([]);
  });

  test("but may remove one of their own specialties, logged as their own change", async () => {
    user(NOOR).doctorSpecialty = ["Spine", "Foot & Ankle"];
    const res = await patchUser(NOOR, { removeSpecialty: "Foot & Ankle" }, NOOR);
    expect(res.status).toBe(200);
    expect((await res.json()).doctorSpecialty).toEqual(["Spine"]);
    expect(user(NOOR).doctorSpecialty).toEqual(["Spine"]);
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toMatchObject({ userId: NOOR, changedBy: NOOR, isAdminAction: false });
    expect(state.logs[0].changes).toEqual([
      { field: "doctorSpecialty", oldValue: ["Spine", "Foot & Ankle"], newValue: ["Spine"] },
    ]);
    // The whole list without one works too (the phone's form).
    user(NOOR).doctorSpecialty = ["Spine", "Foot & Ankle"];
    expect((await patchUser(NOOR, { doctorSpecialty: ["Foot & Ankle"] }, NOOR)).status).toBe(200);
    expect(user(NOOR).doctorSpecialty).toEqual(["Foot & Ankle"]);
  });

  test("a doctor can't remove their last specialty (400 with a clear message)", async () => {
    state.ops = [];
    for (const body of [{ removeSpecialty: "Spine" }, { doctorSpecialty: [] }]) {
      const res = await patchUser(NOOR, body, NOOR);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: LAST_SPECIALTY_MESSAGE, code: DOCTOR_NEEDS_A_SPECIALTY });
    }
    expect(user(NOOR).doctorSpecialty).toEqual(["Spine"]);
    expect(state.ops).toEqual([]);
  });

  test("a triage account may remove its last specialty", async () => {
    user(SAMI).doctorSpecialty = ["Spine"];
    expect((await patchUser(SAMI, { removeSpecialty: "Spine" }, SAMI)).status).toBe(200);
    expect(user(SAMI).doctorSpecialty).toEqual([]);
  });

  test("an admin's direct edit keeps the rule for a doctor", async () => {
    const res = await patchUser(NOOR, { doctorSpecialty: [], firstName: "Nora" }, ADMIN);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe(DOCTOR_NEEDS_A_SPECIALTY);
    expect(user(NOOR).doctorSpecialty).toEqual(["Spine"]);
    expect(user(NOOR).firstName).toBe("Noor");
  });

  test("unless the same save changes the account type away from Doctor", async () => {
    const res = await patchUser(NOOR, { accountType: "Triage", doctorSpecialty: [] }, ADMIN);
    expect(res.status).toBe(200);
    expect(user(NOOR).accountType).toBe("Triage");
    expect(user(NOOR).doctorSpecialty).toEqual([]);
  });

  test("removing a specialty doesn't open the account type to non-admins", async () => {
    user(NOOR).doctorSpecialty = ["Spine", "Foot & Ankle"];
    const res = await patchUser(NOOR, { removeSpecialty: "Spine", accountType: "Triage" }, NOOR);
    expect(res.status).toBe(403);
    expect(user(NOOR).doctorSpecialty).toEqual(["Spine", "Foot & Ankle"]);
    expect(user(NOOR).accountType).toBe(CLINICIAN);
  });

  test("nobody removes someone else's specialty without being an admin", async () => {
    const res = await patchUser(NOOR, { removeSpecialty: "Spine" }, SAMI);
    expect(res.status).toBe(403);
    expect(user(NOOR).doctorSpecialty).toEqual(["Spine"]);
  });

  test("becoming Triage keeps the specialties", async () => {
    const res = await patchUser(NOOR, { accountType: "Triage" }, ADMIN);
    expect(res.status).toBe(200);
    expect(user(NOOR).accountType).toBe("Triage");
    expect(user(NOOR).doctorSpecialty).toEqual(["Spine"]);
  });

  test("sending the values already stored is not a change (whole-form clients keep working)", async () => {
    const res = await patchUser(
      NOOR,
      { accountType: CLINICIAN, doctorSpecialty: ["Spine"], removeSpecialty: "Cardiology", firstName: "Nora" },
      NOOR,
    );
    expect(res.status).toBe(200);
    expect(user(NOOR).firstName).toBe("Nora");
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0].changes).toEqual([{ field: "firstName", oldValue: "Noor", newValue: "Nora" }]);
    expect(state.logs[0].isAdminAction).toBe(false);
  });

  test("an admin changes someone's account type and specialties, logged in the same transaction", async () => {
    const res = await patchUser(SAMI, { accountType: CLINICIAN, doctorSpecialty: ["Foot & Ankle"] }, ADMIN);
    expect(res.status).toBe(200);
    expect(user(SAMI).accountType).toBe(CLINICIAN);
    expect(user(SAMI).doctorSpecialty).toEqual(["Foot & Ankle"]);
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toMatchObject({ userId: SAMI, changedBy: ADMIN, isAdminAction: true });
    expect(state.logs[0].changes).toEqual([
      { field: "accountType", oldValue: "Triage", newValue: CLINICIAN },
      { field: "doctorSpecialty", oldValue: [], newValue: ["Foot & Ankle"] },
    ]);
    const tx = state.ops.map((o) => o.tx);
    expect(tx[0]).not.toBeNull();
    expect(new Set(tx).size).toBe(1);
    // Two writes of the person: the specialties (through lib/specialties/assign.ts), then the
    // account type with the other fields.
    expect(state.ops.map((o) => `${o.op}:${o.table}`)).toEqual(["update:users", "update:users", "insert:logs"]);
  });

  test("an admin's change of their own account type is logged as an admin action", async () => {
    const res = await patchUser(ADMIN, { accountType: "Triage" }, ADMIN);
    expect(res.status).toBe(200);
    expect(state.logs[0].isAdminAction).toBe(true);
  });

  test("if the log can't be written, the change isn't either", async () => {
    state.failInsertInto = "logs";
    const res = await patchUser(SAMI, { accountType: CLINICIAN }, ADMIN);
    expect(res.status).toBe(500);
    expect(user(SAMI).accountType).toBe("Triage");
  });

  test("values the database can't store are refused with 400", async () => {
    for (const accountType of ["Coordinator", "Admin", "Evac", ""]) {
      const res = await patchUser(SAMI, { accountType }, ADMIN);
      expect(res.status).toBe(400);
    }
    expect((await patchUser(NOOR, { doctorSpecialty: ["Cardiology"] }, ADMIN)).status).toBe(400);
    expect(
      (await patchUser(NOOR, { doctorSpecialty: ["Spine", "Foot & Ankle", "Orthopedic Trauma"] }, ADMIN)).status,
    ).toBe(400);
    expect((await patchUser(NOOR, { gender: "Other" }, NOOR)).status).toBe(400);
    expect(state.ops).toEqual([]);
    expect(user(SAMI).accountType).toBe("Triage");
  });
});

describe("POST /api/profile-update-requests", () => {
  test("a non-admin asks; the current value is read from the database", async () => {
    const res = await createRequest({ fieldName: "accountType", requestedValue: "Triage", currentValue: "Lies" }, NOOR);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.replaced).toBe(false);
    expect(state.requests).toHaveLength(1);
    expect(state.requests[0]).toMatchObject({
      userId: NOOR,
      fieldName: "accountType",
      currentValue: CLINICIAN,
      requestedValue: "Triage",
      status: "pending",
    });
    expect(user(NOOR).accountType).toBe(CLINICIAN);
    expect(state.notified).toEqual([`admins:${body.request.id}`]);
  });

  test("a second request for the same field replaces the open one", async () => {
    await createRequest({ fieldName: "doctorSpecialty", requestedValue: ["Foot & Ankle"] }, NOOR);
    const res = await createRequest({ fieldName: "doctorSpecialty", requestedValue: ["Spine", "Foot & Ankle"] }, NOOR);
    expect(res.status).toBe(200);
    expect((await res.json()).replaced).toBe(true);
    expect(state.requests).toHaveLength(1);
    expect(state.requests[0].requestedValue).toEqual(["Spine", "Foot & Ankle"]);
    // Another field is its own request.
    await createRequest({ fieldName: "accountType", requestedValue: "Triage" }, NOOR);
    expect(state.requests).toHaveLength(2);
  });

  test("a reviewed request doesn't block a new one", async () => {
    await createRequest({ fieldName: "accountType", requestedValue: "Triage" }, NOOR);
    state.requests[0].status = "denied";
    const res = await createRequest({ fieldName: "accountType", requestedValue: "Triage" }, NOOR);
    expect(res.status).toBe(201);
    expect(state.requests).toHaveLength(2);
  });

  test("validation: field, value, nothing to change, signed in", async () => {
    expect((await createRequest({ fieldName: "firstName", requestedValue: "X" }, NOOR)).status).toBe(400);
    expect((await createRequest({ fieldName: "accountType", requestedValue: "Coordinator" }, NOOR)).status).toBe(400);
    expect((await createRequest({ fieldName: "doctorSpecialty", requestedValue: ["Cardiology"] }, NOOR)).status).toBe(400);
    expect((await createRequest({ fieldName: "accountType", requestedValue: CLINICIAN }, NOOR)).status).toBe(400);
    expect((await createRequest({ fieldName: "doctorSpecialty", requestedValue: ["Spine"] }, NOOR)).status).toBe(400);
    expect((await createRequest({ fieldName: "accountType" }, NOOR)).status).toBe(400);
    const none = await createRequest({ fieldName: "doctorSpecialty", requestedValue: [] }, NOOR);
    expect(none.status).toBe(400);
    expect((await none.json()).code).toBe(DOCTOR_NEEDS_A_SPECIALTY);
    expect((await createRequest({ fieldName: "accountType", requestedValue: "Triage" }, null)).status).toBe(401);
    expect(state.requests).toEqual([]);
  });

  test("GET lists only the caller's own requests", async () => {
    await createRequest({ fieldName: "accountType", requestedValue: "Triage" }, NOOR);
    await createRequest({ fieldName: "accountType", requestedValue: CLINICIAN }, SAMI);
    const res = await listMine(NOOR, "pending");
    expect(res.status).toBe(200);
    const { requests } = await res.json();
    expect(requests.map((r: Row) => r.userId)).toEqual([NOOR]);
  });
});

describe("PATCH /api/admin/profile-update-requests/[requestId]", () => {
  async function openRequest(as: string, fieldName: string, requestedValue: unknown) {
    const res = await createRequest({ fieldName, requestedValue }, as);
    expect(res.status).toBe(201);
    state.ops = [];
    state.notified = [];
    return (await res.json()).request.id as string;
  }

  test("approve applies the change, closes the request and logs it, in one transaction", async () => {
    const id = await openRequest(NOOR, "accountType", "Triage");
    const res = await review(id, { action: "approve", reviewNotes: " ok " }, ADMIN);
    expect(res.status).toBe(200);
    expect(user(NOOR).accountType).toBe("Triage");
    expect(state.requests[0]).toMatchObject({ status: "approved", reviewedBy: ADMIN, reviewNotes: "ok" });
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toMatchObject({ userId: NOOR, changedBy: ADMIN, isAdminAction: true });
    expect(state.logs[0].changes).toEqual([
      { field: "accountType", oldValue: CLINICIAN, newValue: "Triage", requestId: id, decision: "approved", reviewNotes: "ok" },
    ]);
    expect(state.ops.map((o) => `${o.op}:${o.table}`)).toEqual(["update:requests", "update:users", "insert:logs"]);
    expect(new Set(state.ops.map((o) => o.tx)).size).toBe(1);
    expect(state.ops[0].tx).not.toBeNull();
    expect(state.notified).toEqual([`user:${id}:approved`]);
  });

  test("the log's old value is the person's value at approval time", async () => {
    const id = await openRequest(NOOR, "doctorSpecialty", ["Foot & Ankle"]);
    user(NOOR).doctorSpecialty = ["Orthopedic Trauma"]; // changed by an admin meanwhile
    await review(id, { action: "approve" }, ADMIN);
    expect(user(NOOR).doctorSpecialty).toEqual(["Foot & Ankle"]);
    expect(state.logs[0].changes[0]).toMatchObject({ oldValue: ["Orthopedic Trauma"], newValue: ["Foot & Ankle"] });
  });

  test("decline leaves the profile as it was and logs the decision", async () => {
    const id = await openRequest(NOOR, "doctorSpecialty", ["Foot & Ankle"]);
    const res = await review(id, { action: "deny", reviewNotes: "Licence first" }, ADMIN);
    expect(res.status).toBe(200);
    expect(user(NOOR).doctorSpecialty).toEqual(["Spine"]);
    expect(state.requests[0].status).toBe("denied");
    expect(state.logs[0].changes).toEqual([
      {
        field: "doctorSpecialty",
        oldValue: ["Spine"],
        newValue: ["Spine"],
        requestId: id,
        decision: "denied",
        requestedValue: ["Foot & Ankle"],
        reviewNotes: "Licence first",
      },
    ]);
    expect(state.ops.map((o) => `${o.op}:${o.table}`)).toEqual(["update:requests", "insert:logs"]);
    expect(new Set(state.ops.map((o) => o.tx)).size).toBe(1);
  });

  test("if the log can't be written, nothing changes and the request stays open", async () => {
    const id = await openRequest(NOOR, "accountType", "Triage");
    state.failInsertInto = "logs";
    const res = await review(id, { action: "approve" }, ADMIN);
    expect(res.status).toBe(500);
    expect(user(NOOR).accountType).toBe(CLINICIAN);
    expect(state.requests[0].status).toBe("pending");
    expect(state.logs).toEqual([]);
  });

  test("a reviewed request can't be reviewed again", async () => {
    const id = await openRequest(NOOR, "accountType", "Triage");
    expect((await review(id, { action: "deny" }, ADMIN)).status).toBe(200);
    expect((await review(id, { action: "approve" }, ADMIN)).status).toBe(409);
    expect(user(NOOR).accountType).toBe(CLINICIAN);
    expect(state.logs).toHaveLength(1);
  });

  test("a stored value the database can't hold is not applied (422, stays open)", async () => {
    const id = await openRequest(NOOR, "accountType", "Triage");
    state.requests[0].requestedValue = "Evac"; // written before values were checked
    const res = await review(id, { action: "approve" }, ADMIN);
    expect(res.status).toBe(422);
    expect(state.requests[0].status).toBe("pending");
    expect(user(NOOR).accountType).toBe(CLINICIAN);
    expect((await review(id, { action: "deny" }, ADMIN)).status).toBe(200);
  });

  test("approving a request that would leave a doctor without a specialty is refused (stays open)", async () => {
    user(NOOR).doctorSpecialty = ["Spine", "Foot & Ankle"];
    const id = await openRequest(NOOR, "doctorSpecialty", ["Spine"]);
    state.requests[0].requestedValue = []; // an old row
    const res = await review(id, { action: "approve" }, ADMIN);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe(DOCTOR_NEEDS_A_SPECIALTY);
    expect(state.requests[0].status).toBe("pending");
    expect(user(NOOR).doctorSpecialty).toEqual(["Spine", "Foot & Ankle"]);
    expect((await review(id, { action: "deny" }, ADMIN)).status).toBe(200);
  });

  test("only admins review; the action must be approve or deny", async () => {
    const id = await openRequest(NOOR, "accountType", "Triage");
    // Signed in but not an admin: 403 (the admin rule, lib/org/http.ts).
    expect((await review(id, { action: "approve" }, SAMI)).status).toBe(403);
    expect((await review(id, { action: "approve" }, NOOR)).status).toBe(403);
    expect((await review(id, { action: "maybe" }, ADMIN)).status).toBe(400);
    expect(state.requests[0].status).toBe("pending");
    expect(user(NOOR).accountType).toBe(CLINICIAN);
  });

  test("a withdrawn request can't be reviewed: 409 says so", async () => {
    const id = await openRequest(NOOR, "accountType", "Triage");
    expect((await withdraw(id, { action: "withdraw" }, NOOR)).status).toBe(200);
    const res = await review(id, { action: "approve" }, ADMIN);
    expect(res.status).toBe(409);
    expect((await res.json()).outcome).toBe("withdrawn");
    expect(user(NOOR).accountType).toBe(CLINICIAN);
  });
});

describe("an admin's direct change closes the open request for that field", () => {
  async function openRequest(as: string, fieldName: string, requestedValue: unknown) {
    const res = await createRequest({ fieldName, requestedValue }, as);
    expect(res.status).toBe(201);
    state.ops = [];
    return (await res.json()).request.id as string;
  }

  test("a different value: the request is closed, logged with the change", async () => {
    const id = await openRequest(SAMI, "accountType", CLINICIAN);
    const other = await openRequest(SAMI, "doctorSpecialty", ["Spine"]);
    // The admin sets the specialties only: the specialty request closes, the other stays open.
    const res = await patchUser(SAMI, { doctorSpecialty: ["Foot & Ankle"] }, ADMIN);
    expect(res.status).toBe(200);
    const byId = (rid: string) => state.requests.find((r) => r.id === rid)!;
    expect(byId(other)).toMatchObject({
      status: "closed",
      // The admin set something other than what was asked.
      closedMatch: false,
      reviewedBy: ADMIN,
      // Kept for older app builds, which read only the note.
      reviewNotes: REQUEST_SUPERSEDED_NOTE,
    });
    expect(requestOutcome(byId(other) as { status: string })).toBe("closed");
    // The account type request is another field: still open.
    expect(byId(id).status).toBe("pending");
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0].changes).toEqual([
      { field: "doctorSpecialty", oldValue: [], newValue: ["Foot & Ankle"] },
      {
        field: "doctorSpecialty",
        oldValue: ["Foot & Ankle"],
        newValue: ["Foot & Ankle"],
        requestId: other,
        decision: "superseded",
        requestedValue: ["Spine"],
      },
    ]);
    // Same transaction as the change.
    expect(new Set(state.ops.map((o) => o.tx)).size).toBe(1);
    expect(state.ops[0].tx).not.toBeNull();
  });

  test("the value that was asked for: the request is closed too (the log says what was set)", async () => {
    const id = await openRequest(SAMI, "accountType", CLINICIAN);
    expect((await patchUser(SAMI, { accountType: CLINICIAN }, ADMIN)).status).toBe(200);
    const row = state.requests.find((r) => r.id === id)!;
    expect(row.status).toBe("closed");
    expect(row.closedMatch).toBe(true);
    expect(row.reviewNotes).toBe(REQUEST_SUPERSEDED_NOTE);
    expect(state.logs[0].changes[1]).toMatchObject({ requestId: id, decision: "superseded", requestedValue: CLINICIAN });
  });

  test("specialties set as asked in another order count as changed as asked", async () => {
    const id = await openRequest(SAMI, "doctorSpecialty", ["Spine", "Foot & Ankle"]);
    const res = await patchUser(SAMI, { doctorSpecialty: ["Foot & Ankle", "Spine"] }, ADMIN);
    expect(res.status).toBe(200);
    expect(state.requests.find((r) => r.id === id)).toMatchObject({ status: "closed", closedMatch: true });
  });

  test("the person's own specialty removal leaves their request open", async () => {
    user(NOOR).doctorSpecialty = ["Spine", "Foot & Ankle"];
    const id = await openRequest(NOOR, "doctorSpecialty", ["Spine", "Orthopedic Trauma"]);
    expect((await patchUser(NOOR, { removeSpecialty: "Foot & Ankle" }, NOOR)).status).toBe(200);
    expect(state.requests.find((r) => r.id === id)!.status).toBe("pending");
  });

  test("if the log can't be written, the request stays open too", async () => {
    const id = await openRequest(SAMI, "accountType", CLINICIAN);
    state.failInsertInto = "logs";
    expect((await patchUser(SAMI, { accountType: CLINICIAN }, ADMIN)).status).toBe(500);
    expect(state.requests.find((r) => r.id === id)!.status).toBe("pending");
    expect(user(SAMI).accountType).toBe("Triage");
  });
});

describe("PATCH /api/profile-update-requests/[requestId] (withdraw)", () => {
  async function openRequest(as: string, fieldName: string, requestedValue: unknown) {
    const res = await createRequest({ fieldName, requestedValue }, as);
    expect(res.status).toBe(201);
    state.ops = [];
    return (await res.json()).request.id as string;
  }

  test("the sender withdraws their open request; it closes and is logged in one transaction", async () => {
    const id = await openRequest(NOOR, "accountType", "Triage");
    const res = await withdraw(id, { action: "withdraw" }, NOOR);
    expect(res.status).toBe(200);
    const row = state.requests[0];
    expect(row).toMatchObject({ status: "withdrawn", reviewedBy: NOOR, reviewNotes: REQUEST_WITHDRAWN_NOTE });
    expect(requestOutcome(row as { status: string })).toBe("withdrawn");
    expect(user(NOOR).accountType).toBe(CLINICIAN);
    expect(state.logs).toHaveLength(1);
    expect(state.logs[0]).toMatchObject({ userId: NOOR, changedBy: NOOR, isAdminAction: false });
    expect(state.logs[0].changes).toEqual([
      { field: "accountType", oldValue: CLINICIAN, newValue: CLINICIAN, requestId: id, decision: "withdrawn", requestedValue: "Triage" },
    ]);
    expect(state.ops.map((o) => `${o.op}:${o.table}`)).toEqual(["update:requests", "insert:logs"]);
    expect(new Set(state.ops.map((o) => o.tx)).size).toBe(1);
    // Nothing open any more: a new request can be sent.
    expect((await createRequest({ fieldName: "accountType", requestedValue: "Triage" }, NOOR)).status).toBe(201);
  });

  test("someone else's request reads as missing; a closed one is 409", async () => {
    const id = await openRequest(NOOR, "accountType", "Triage");
    expect((await withdraw(id, { action: "withdraw" }, SAMI)).status).toBe(404);
    expect((await withdraw(id, { action: "withdraw" }, ADMIN)).status).toBe(404);
    expect(state.requests[0].status).toBe("pending");
    expect((await review(id, { action: "deny" }, ADMIN)).status).toBe(200);
    const again = await withdraw(id, { action: "withdraw" }, NOOR);
    expect(again.status).toBe(409);
    expect((await again.json()).outcome).toBe("declined");
  });

  test("validation: action, id, signed in", async () => {
    const id = await openRequest(NOOR, "accountType", "Triage");
    expect((await withdraw(id, { action: "cancel" }, NOOR)).status).toBe(400);
    expect((await withdraw("not-an-id", { action: "withdraw" }, NOOR)).status).toBe(404);
    expect((await withdraw(id, { action: "withdraw" }, null)).status).toBe(401);
    expect(state.requests[0].status).toBe("pending");
    expect(state.logs).toEqual([]);
  });

  test("if the log can't be written, the request stays open", async () => {
    const id = await openRequest(NOOR, "accountType", "Triage");
    state.failInsertInto = "logs";
    expect((await withdraw(id, { action: "withdraw" }, NOOR)).status).toBe(500);
    expect(state.requests[0].status).toBe("pending");
  });
});

describe("request statuses", () => {
  test("the database enum matches the shared list; mission requests keep their own", () => {
    expect([...profileRequestStatusEnum.enumValues]).toEqual([...PROFILE_REQUEST_STATUSES]);
    expect([...requestStatusEnum.enumValues]).toEqual(["pending", "approved", "denied"]);
  });

  test("GET filters by the new statuses too", async () => {
    await createRequest({ fieldName: "accountType", requestedValue: "Triage" }, NOOR);
    state.requests[0].status = "withdrawn";
    const res = await listMine(NOOR, "withdrawn");
    expect(res.status).toBe(200);
    expect((await res.json()).requests).toHaveLength(1);
  });
});

afterAll(() => stopTestSessions());
