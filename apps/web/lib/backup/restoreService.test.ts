import { describe, expect, test } from "bun:test";
import {
  buildUpsertSQL,
  fillCallRecords,
  groupByColumns,
  mapRecord,
  normalizeMrn,
  sortByCreation,
  tablesFromBackupData,
  timestampMs,
  TouchedIds,
  withCompanionTables,
} from "./restoreService";
import { convertRowToSnakeCase } from "./backupGenerator";
import { TABLE_COLUMN_MAPS, TABLE_RESTORE_ORDER } from "./columnMaps";
import { splitBackupTables } from "./tables";

describe("normalizeMrn", () => {
  test("keeps positive whole numbers, also as text", () => {
    expect(normalizeMrn(12)).toBe(12);
    expect(normalizeMrn("000123")).toBe(123);
  });
  test("drops empty and invalid values", () => {
    for (const v of [null, undefined, "", 0, -3, 1.5, "abc"]) expect(normalizeMrn(v)).toBeUndefined();
  });
});

describe("mapRecord", () => {
  test("patients keep a record number from the backup", () => {
    const r = mapRecord({ id: "p1", first_name: "A", mrn: 7 }, "patients");
    expect(r).toEqual({ id: "p1", firstName: "A", mrn: 7 });
  });
  test("a patient without a record number leaves the column to its default", () => {
    expect(mapRecord({ id: "p1", mrn: null }, "patients")).toEqual({ id: "p1" });
    expect(mapRecord({ id: "p2" }, "patients")).toEqual({ id: "p2" });
  });
  test("json columns holding arrays go back as JSON text", () => {
    const r = mapRecord({ id: "m1", hospitals: '[{"name":"A"}]', urls: "[]" }, "missions")!;
    expect(r.hospitals).toBe('[{"name":"A"}]');
    expect(r.urls).toBe("[]");
    const p = mapRecord({ id: "p1", phone: '{"countryCode":"+962"}' }, "patients")!;
    expect(p.phone).toEqual({ countryCode: "+962" });
  });
  test("list items map every column", () => {
    const r = mapRecord(
      {
        id: "i1",
        patient_id: "p1",
        kind: "problem",
        text: "Type 2 diabetes",
        code_system: "http://hl7.org/fhir/sid/icd-10-cm",
        code: "E11.9",
        code_display: "Type 2 diabetes mellitus without complications",
        status: "active",
        start_date: "2024-01-02",
        source: "clinician",
        recorded_by_id: "u1",
        recorded_by_name: "Dr A",
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      "patient_list_items",
    );
    expect(r).toMatchObject({
      patientId: "p1",
      codeSystem: "http://hl7.org/fhir/sid/icd-10-cm",
      code: "E11.9",
      startDate: "2024-01-02",
      recordedById: "u1",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
  });
});

describe("groupByColumns and buildUpsertSQL", () => {
  test("records with and without a record number go to separate statements", () => {
    const groups = groupByColumns([{ id: "a", mrn: 1 }, { id: "b" }, { id: "c", mrn: 3 }]);
    expect(groups.map((g) => g.map((r) => r.id))).toEqual([["a", "c"], ["b"]]);
  });
  test("a column the records don't carry is neither inserted nor overwritten", () => {
    const q = buildUpsertSQL("patients", [{ id: "b", firstName: "B" }], "overwrite")!;
    expect(q.query).not.toContain("mrn");
    expect(q.query).toContain(`"first_name" = EXCLUDED."first_name"`);
  });
  test("newer_wins on list items compares updated_at", () => {
    const q = buildUpsertSQL(
      "patient_list_items",
      [{ id: "i", text: "x", updatedAt: "2026-01-01" }],
      "newer_wins",
    )!;
    expect(q.query).toContain(`WHERE EXCLUDED."updated_at" > "patient_list_items"."updated_at"`);
  });
});

describe("sortByCreation", () => {
  test("orders ISO and Postgres-text timestamps together; missing times go last", () => {
    const out = sortByCreation([
      { id: "c" },
      { id: "b", createdAt: "2026-12-07 02:51:31.501-05" },
      { id: "a", createdAt: "2026-12-07T06:00:00.000Z" },
    ]);
    expect(out.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(timestampMs("2026-12-07 02:51:31-05")).toBe(Date.parse("2026-12-07T07:51:31Z"));
  });
});

describe("withCompanionTables", () => {
  const withRows = { version: 1, tables: { patients: { columns: [], records: [{ id: "p" }] }, patient_list_items: { columns: [], records: [{ id: "i", patient_id: "p" }] } } };
  const oldBackup = { version: 1, tables: { patients: { columns: [], records: [{ id: "p" }] } } };
  test("list rows come along with patients when the backup has them", () => {
    expect(withCompanionTables(["patients"], tablesFromBackupData(withRows))).toEqual(["patients", "patient_list_items"]);
  });
  test("an old backup without list rows adds nothing", () => {
    expect(withCompanionTables(["patients"], tablesFromBackupData(oldBackup))).toEqual(["patients"]);
  });
  test("no patients selected: nothing added", () => {
    expect(withCompanionTables(["notes"], tablesFromBackupData(withRows))).toEqual(["notes"]);
  });
});

describe("TouchedIds (noted while records stream past)", () => {
  const touched = (tables: Record<string, any[]>) => {
    const t = new TouchedIds();
    for (const [name, records] of Object.entries(tables)) for (const r of records) t.note(name, r);
    return { patients: [...t.patients].sort(), rxOrders: [...t.rxOrders].sort() };
  };
  const patients = [{ id: "p1" }, { id: "p2" }];
  const items = [{ id: "i1", patient_id: "p2" }, { id: "i2", patient_id: "p3" }];
  const orders = [{ id: "o1" }, { id: "o2" }];
  const rxItems = [{ id: "i1", rx_order_id: "o3" }, { id: "i2", rx_order_id: "o1" }];

  test("patients and the patients of restored list rows", () => {
    expect(touched({ patients, patient_list_items: items }).patients).toEqual(["p1", "p2", "p3"]);
    expect(touched({ patient_list_items: items }).patients).toEqual(["p2", "p3"]);
  });
  test("orders restored, plus orders of restored item rows", () => {
    expect(touched({ rx_orders: orders }).rxOrders).toEqual(["o1", "o2"]);
    expect(touched({ rx_orders: orders, rx_order_items: rxItems }).rxOrders).toEqual(["o1", "o2", "o3"]);
  });
  test("other tables and odd records touch nothing", () => {
    expect(touched({ notes: [{ id: "n1", patient_id: "p9" }], patients: [null, 42, "x", { id: 7 }] })).toEqual({
      patients: [],
      rxOrders: [],
    });
    expect(TouchedIds.tracks("notes")).toBe(false);
    expect(TouchedIds.tracks("rx_order_items")).toBe(true);
  });
});

describe("video calls in backups (Q83)", () => {
  const phoneRow = {
    id: "c1",
    patient_id: "p1",
    room_name: "patient-p1-abc",
    started_by_id: "u1",
    status: "completed",
    started_at: "2026-12-01T10:00:00.000Z",
    ended_at: "2026-12-01T10:20:00.000Z",
    duration_seconds: 1,
    created_at: "2026-12-01T09:55:00.000Z",
    updated_at: "2026-12-01T10:20:00.000Z",
  };
  test("the join link is never in a backup, and is_revoked comes back as a boolean", () => {
    expect(TABLE_COLUMN_MAPS.video_call_sessions.columns.invite_token).toBeUndefined();
    const r = convertRowToSnakeCase(
      { id: "c1", invite_token: "secret-link", is_revoked: true, room_name: "r" },
      "video_call_sessions",
    )!;
    expect(r).toEqual({ id: "c1", is_revoked: 1, room_name: "r" });
    expect(mapRecord(r, "video_call_sessions")).toEqual({ id: "c1", isRevoked: true, roomName: "r" });
  });
  test("a phone row maps; duration 1 stays a number", () => {
    const r = mapRecord(phoneRow, "video_call_sessions")!;
    expect(r).toMatchObject({ patientId: "p1", status: "completed", durationSeconds: 1 });
  });
  test("every call gets a fresh join link and an expiry; the upsert never overwrites a link here", () => {
    const now = new Date("2026-12-13T00:00:00Z");
    const fresh = mapRecord(phoneRow, "video_call_sessions")!;
    const noEnd = mapRecord({ ...phoneRow, id: "c2", ended_at: null }, "video_call_sessions")!;
    fillCallRecords([fresh, noEnd], now);
    expect(fresh.inviteToken).toMatch(/^[0-9a-f]{48}$/);
    expect(fresh.expiresAt).toBe("2026-12-01T10:20:00.000Z");
    expect(noEnd.expiresAt).toBe("2026-12-01T09:55:00.000Z");
    expect(fresh.inviteToken).not.toBe(noEnd.inviteToken);
    // A call already on this server keeps its own link: inserted for a new row, never updated.
    for (const strategy of ["overwrite", "newer_wins"] as const) {
      const q = buildUpsertSQL("video_call_sessions", [fresh], strategy)!;
      expect(q.query).toContain(`"invite_token"`);
      expect(q.query).not.toContain(`"invite_token" = EXCLUDED`);
      expect(q.query).toContain(`"status" = EXCLUDED."status"`);
    }
  });
  test("calls restore after patients and before visits and photos", () => {
    const at = (t: string) => TABLE_RESTORE_ORDER.indexOf(t);
    expect(at("video_call_sessions")).toBeGreaterThan(at("patients"));
    expect(at("video_call_sessions")).toBeLessThan(at("patient_encounters"));
    expect(at("video_call_sessions")).toBeLessThan(at("patient_media"));
    expect(TABLE_COLUMN_MAPS.patient_media.columns.video_call_session_id).toBe("videoCallSessionId");
  });
  test("in both backup modes; a phone manifest naming it is accepted", () => {
    expect(splitBackupTables(["video_call_sessions"], "clinical").known).toEqual(["video_call_sessions"]);
    expect(splitBackupTables(["video_call_sessions"], "full_migration").known).toEqual(["video_call_sessions"]);
  });
});

describe("splitBackupTables", () => {
  test("a newer phone's table names are ignored, not refused", () => {
    const manifest = [
      { tableName: "patients", recordCount: 2 },
      { tableName: "patient_encounters", recordCount: 1 },
      { tableName: "a_table_from_a_later_release", recordCount: 3 },
    ];
    const { known, ignored } = splitBackupTables(manifest, "clinical", (t) => t.tableName);
    expect(known.map((t) => t.tableName)).toEqual(["patients", "patient_encounters"]);
    expect(ignored).toEqual(["a_table_from_a_later_release"]);
  });
  test("plain names, and full-migration tables only in that mode", () => {
    expect(splitBackupTables(["users", "notes"], "clinical")).toEqual({ known: ["notes"], ignored: ["users"] });
    expect(splitBackupTables(["users", "notes"], "full_migration").ignored).toEqual([]);
    expect(splitBackupTables(["rx_order_items"], "clinical").known).toEqual(["rx_order_items"]);
  });
});
