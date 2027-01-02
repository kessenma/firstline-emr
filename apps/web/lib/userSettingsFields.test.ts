// PATCH /api/user-settings/{id} writes a listed set of preference fields and
// nothing else from the request.
//
//   - Every column of `user_settings` is either on the list or named below with
//     why the route does not write it, so a new column is a decision.
//   - Driven through the route with a stand-in database: fields that are not on
//     the list never reach the row, whatever a client sends.

import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { getTableColumns } from "drizzle-orm";
import { dalStandIn } from "@/lib/testing/dalStandIn";
import { routeDb } from "@/lib/testing/routeDb";
import * as schemaModule from "@/db/schema";
import { CLINICIAN } from "@firstline/shared/user";
import { USER_SETTINGS_FIELDS, preferenceFieldsOf } from "./userSettingsFields";

/** Columns the route does not write, and why. */
const NOT_WRITTEN: Record<string, string> = {
  id: "the row's own id",
  userId: "whose settings these are: taken from the address and the session",
  demoSpace: "set by the database for a demo visitor's copy",
  saveLastPage: "no longer used",
  codeListNoticesDismissedAt: "set by its own admin route",
  createdAt: "set by the database",
  updatedAt: "set by the route itself",
};

const PERSON = "aaaaaaaa-0000-4000-8000-0000000000d1";
const OTHER = "aaaaaaaa-0000-4000-8000-0000000000d2";
const SESSION = { isAuth: true, userId: PERSON, email: "pat@example.test", accountType: "Triage", isAdmin: false, doctorSpecialty: [] };

let current: unknown = SESSION;
const fake = routeDb({
  answer(table) {
    if (table === "users") return [{ id: PERSON, firstName: "Pat", lastName: "Person", email: "pat@example.test", accountType: "Triage", countries: [], languages: [], doctorSpecialty: [] }];
    if (table === "user_settings") return [{ id: "s-1", userId: PERSON, themeMode: "system" }];
    return [];
  },
  answerWrite(w) {
    return w.table === "user_settings" ? [{ id: "s-1", userId: PERSON, ...(w.values as object) }] : [];
  },
});
mock.module("@/db", () => ({ ...schemaModule, ...fake.connStandIn }));
mock.module("@/db/connection", () => fake.connStandIn);
const dal = dalStandIn(() => current);
mock.module("@/lib/dal", () => dal.module);

const realConsole = { log: console.log, error: console.error };
afterAll(() => {
  Object.assign(console, realConsole);
  fake.handOver();
  dal.handOver();
});
beforeEach(() => {
  current = SESSION;
  fake.reset();
  console.log = () => {};
  console.error = () => {};
});

async function patch(body: unknown, id = PERSON) {
  const { NextRequest } = await import("next/server");
  const { PATCH } = await import("@/app/api/user-settings/[id]/route");
  const req = new NextRequest(`http://localhost:3456/api/user-settings/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
  const res: Response = await PATCH(req, { params: Promise.resolve({ id }) });
  return res.status;
}

const written = (table: string) =>
  fake.writes.filter((w) => w.table === table && w.op === "update").map((w) => w.values as Record<string, unknown>);

describe("the list of preference fields", () => {
  const columns = Object.keys(getTableColumns(schemaModule.userSettings));

  test("every column of user_settings is on the list or named as not written", () => {
    const undecided = columns.filter((c) => !(USER_SETTINGS_FIELDS as readonly string[]).includes(c) && !(c in NOT_WRITTEN));
    expect(undecided).toEqual([]);
  });

  test("every listed field is a column, and none is on both sides", () => {
    expect(USER_SETTINGS_FIELDS.filter((f) => !columns.includes(f))).toEqual([]);
    expect(USER_SETTINGS_FIELDS.filter((f) => f in NOT_WRITTEN)).toEqual([]);
    expect(new Set(USER_SETTINGS_FIELDS).size).toBe(USER_SETTINGS_FIELDS.length);
  });

  test("preferenceFieldsOf keeps listed fields as sent, null and false included, and drops the rest", () => {
    expect(
      preferenceFieldsOf({ themeMode: "dark", quietHoursStart: null, notifyCalls: false, userId: OTHER, id: "x", demoSpace: OTHER, __proto__: { lastView: "/x" }, made_up: 1 }),
    ).toEqual({ themeMode: "dark", quietHoursStart: null, notifyCalls: false });
    for (const junk of [null, undefined, "text", 3, ["themeMode"]]) expect(preferenceFieldsOf(junk)).toEqual({});
  });
});

describe("PATCH /api/user-settings/{id}", () => {
  test("listed preferences are written", async () => {
    expect(await patch({ settings: { themeMode: "dark", notifyCalls: false, patientChartView: "dashboard", unitSystem: "us" } })).toBe(200);
    const [row] = written("user_settings");
    expect(row).toMatchObject({ themeMode: "dark", notifyCalls: false, patientChartView: "dashboard", unitSystem: "us" });
    expect(row.updatedAt).toBeInstanceOf(Date);
  });

  test("anything else in the request is left out of the row", async () => {
    expect(
      await patch({
        settings: {
          themeMode: "dark",
          userId: OTHER,
          id: "another-row",
          demoSpace: OTHER,
          codeListNoticesDismissedAt: "2026-01-01T00:00:00Z",
          saveLastPage: true,
          createdAt: "2020-01-01T00:00:00Z",
          name: "Someone Else",
          email: "else@example.test",
          accountType: CLINICIAN,
          doctorSpecialty: ["Spine"],
          madeUp: 1,
        },
      }),
    ).toBe(200);
    const [row] = written("user_settings");
    expect(Object.keys(row).sort()).toEqual(["themeMode", "updatedAt"]);
    // Nothing of it reached the person's own row either.
    expect(written("users")).toEqual([]);
  });

  test("every key that reaches the row is on the list, for a body naming every column", async () => {
    const everything = Object.fromEntries(Object.keys(getTableColumns(schemaModule.userSettings)).map((c) => [c, "x"]));
    // The checked fields need values they accept (validateTimeDisplayPatch, My cases round 2).
    const checked = { unitSystem: "metric", numberFormat: "point", dateFormat: "month", timeFormat: "24h", timeZoneMode: "home", homeTimeZone: "Asia/Amman", whatsNewSeen: [] };
    expect(await patch({ settings: { ...everything, ...checked } })).toBe(200);
    const [row] = written("user_settings");
    const allowed = new Set<string>([...USER_SETTINGS_FIELDS, "updatedAt"]);
    expect(Object.keys(row).filter((k) => !allowed.has(k))).toEqual([]);
    expect(Object.keys(row)).toHaveLength(USER_SETTINGS_FIELDS.length + 1);
  });

  test("the number, date and time formats are written (README D21)", async () => {
    expect(await patch({ settings: { numberFormat: "comma", dateFormat: "iso", timeFormat: "12h" } })).toBe(200);
    expect(written("user_settings")[0]).toMatchObject({ numberFormat: "comma", dateFormat: "iso", timeFormat: "12h" });
    for (const numberFormat of ["point", "comma", "arabic"]) {
      expect(await patch({ settings: { numberFormat } })).toBe(200);
    }
    for (const dateFormat of ["month", "dmy", "mdy", "iso"]) {
      expect(await patch({ settings: { dateFormat } })).toBe(200);
    }
  });

  test("an unknown format is refused and nothing is written", async () => {
    fake.writes.length = 0;
    for (const bad of [{ numberFormat: "roman" }, { dateFormat: "yyyy" }, { timeFormat: "13h" }, { numberFormat: null }, { dateFormat: 3 }]) {
      expect(await patch({ settings: bad })).toBe(400);
    }
    expect(fake.writes).toEqual([]);
  });

  test("bad time display values are refused, and nothing is written", async () => {
    expect(await patch({ settings: { timeFormat: "13h" } })).toBe(400);
    expect(await patch({ settings: { timeZoneMode: "home", homeTimeZone: "Mars/Olympus" } })).toBe(400);
    expect(written("user_settings")).toEqual([]);
  });

  test("countries and languages still go to the person's own row", async () => {
    expect(await patch({ settings: { countries: ["Lebanon"], languages: ["Arabic"] } })).toBe(200);
    expect(written("users")[0]).toMatchObject({ countries: ["Lebanon"], languages: ["Arabic"] });
    expect(Object.keys(written("user_settings")[0])).toEqual(["updatedAt"]);
  });

  test("a wrong unit system is refused as before, and someone else's settings are not reachable", async () => {
    expect(await patch({ settings: { unitSystem: "stones" } })).toBe(400);
    expect(await patch({ settings: { themeMode: "dark" } }, OTHER)).toBe(401);
    current = null;
    expect(await patch({ settings: { themeMode: "dark" } })).toBe(401);
    expect(fake.writes).toEqual([]);
  });

  test("the What's new lines read are stored as a sorted list of keys (whats-new-in-the-apps.md W6)", async () => {
    expect(await patch({ settings: { whatsNewSeen: ["0123abcd", "0000ffff", "0123abcd"] } })).toBe(200);
    expect(written("user_settings")[0]).toMatchObject({ whatsNewSeen: '["0000ffff","0123abcd"]' });
    expect(await patch({ settings: { whatsNewSeen: null } })).toBe(200);
    expect(written("user_settings")[1]).toMatchObject({ whatsNewSeen: null });
  });

  test("What's new lines: only the person's own row, and anything but null or a list of keys is refused", async () => {
    expect(await patch({ settings: { whatsNewSeen: ["0123abcd"] } }, OTHER)).toBe(401);
    current = null;
    expect(await patch({ settings: { whatsNewSeen: ["0123abcd"] } })).toBe(401);
    current = SESSION;
    for (const bad of ["0123abcd", '["0123abcd"]', {}, 7, [1], ["ABCDEF12"], ["not-a-key"], ["0123abcd", null]]) {
      expect(await patch({ settings: { whatsNewSeen: bad } })).toBe(400);
    }
    expect(fake.writes).toEqual([]);
  });
});
