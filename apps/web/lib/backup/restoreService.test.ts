import { describe, expect, test } from "bun:test";
import {
  buildUpsertSQL,
  groupByColumns,
  mapRecord,
  normalizeMrn,
  sortByCreation,
  timestampMs,
  touchedPatientIds,
  touchedRxOrderIds,
  withCompanionTables,
} from "./restoreService";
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
    expect(withCompanionTables(["patients"], withRows)).toEqual(["patients", "patient_list_items"]);
  });
  test("an old backup without list rows adds nothing", () => {
    expect(withCompanionTables(["patients"], oldBackup)).toEqual(["patients"]);
  });
  test("no patients selected: nothing added", () => {
    expect(withCompanionTables(["notes"], withRows)).toEqual(["notes"]);
  });
});

describe("touchedPatientIds", () => {
  const data = {
    version: 1,
    tables: {
      patients: { columns: [], records: [{ id: "p1" }, { id: "p2" }] },
      patient_list_items: { columns: [], records: [{ id: "i1", patient_id: "p2" }, { id: "i2", patient_id: "p3" }] },
    },
  };
  test("patients and the patients of restored list rows", () => {
    expect(touchedPatientIds(data, ["patients", "patient_list_items"]).sort()).toEqual(["p1", "p2", "p3"]);
  });
  test("only tables that were restored count", () => {
    expect(touchedPatientIds(data, ["notes"])).toEqual([]);
    expect(touchedPatientIds(data, ["patient_list_items"]).sort()).toEqual(["p2", "p3"]);
  });
});

describe("touchedRxOrderIds", () => {
  const data = {
    version: 1,
    tables: {
      rx_orders: { columns: [], records: [{ id: "o1" }, { id: "o2" }] },
      rx_order_items: { columns: [], records: [{ id: "i1", rx_order_id: "o3" }, { id: "i2", rx_order_id: "o1" }] },
    },
  };
  test("orders restored, plus orders of restored item rows", () => {
    expect(touchedRxOrderIds(data, ["rx_orders"]).sort()).toEqual(["o1", "o2"]);
    expect(touchedRxOrderIds(data, ["rx_orders", "rx_order_items"]).sort()).toEqual(["o1", "o2", "o3"]);
    expect(touchedRxOrderIds(data, ["patients"])).toEqual([]);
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
