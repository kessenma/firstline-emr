// A backup made before the cutover names five columns as they were named then, and says a
// person's and a patient's specialties as a list on their record (plan
// docs/features/specialties-and-demo-entry, "Who reads what afterwards", Backups). A restore
// reads both shapes and writes the database's names of today.
import { describe, expect, test } from "bun:test";
import { COLUMN_NAMES_BEFORE_THE_CUTOVER, TABLE_COLUMN_MAPS, getReversedColumnMap } from "./columnMaps";
import { buildUpsertSQL, mapRecord, takeSpecialtyLists } from "./restoreService";

const ORDER_ID = "00000000-0000-4000-8000-0000000000d1";
const PATIENT_ID = "00000000-0000-4000-8000-0000000000e1";

/** The column list of the statement a restore would run for these records. */
const columnsOf = (table: string, records: Record<string, any>[]) => {
  const { query } = buildUpsertSQL(table, records, "overwrite")!;
  return query.slice(query.indexOf("(") + 1, query.indexOf(")")).split(", ");
};

describe("a backup made before the cutover: the five renamed columns", () => {
  test("the list of old names: each points at a column the map has today", () => {
    expect(COLUMN_NAMES_BEFORE_THE_CUTOVER).toEqual({
      patients: { has_specialty_without_doctors: "has_specialty_without_clinicians" },
      med_orders: { prescribing_dr: "prescriber_name" },
      rx_orders: { prescribing_dr: "prescriber_name", doctor_specialty: "prescriber_specialty" },
    });
    for (const [table, names] of Object.entries(COLUMN_NAMES_BEFORE_THE_CUTOVER)) {
      for (const [before, today] of Object.entries(names)) {
        expect(`${table}.${today}: ${today in TABLE_COLUMN_MAPS[table].columns}`).toBe(`${table}.${today}: true`);
        expect(`${table}.${before}: ${before in TABLE_COLUMN_MAPS[table].columns}`).toBe(`${table}.${before}: false`);
      }
    }
  });

  test("a prescription: who prescribed and their specialty come back from the old names, into the new columns", () => {
    const old = mapRecord({ id: ORDER_ID, prescribing_dr: "Made Up", doctor_specialty: "Spine" }, "rx_orders")!;
    const today = mapRecord({ id: ORDER_ID, prescriber_name: "Made Up", prescriber_specialty: "Spine" }, "rx_orders")!;
    expect(old).toEqual(today);
    expect(old).toEqual({ id: ORDER_ID, prescribingDr: "Made Up", doctorSpecialty: "Spine" });
    expect(columnsOf("rx_orders", [old]).sort()).toEqual(['"id"', '"prescriber_name"', '"prescriber_specialty"']);
  });

  test("a medication order: who prescribed comes back from the old name (a backup never carried its specialty text)", () => {
    const old = mapRecord({ id: ORDER_ID, prescribing_dr: "Made Up", doctor_specialty: "Spine" }, "med_orders")!;
    expect(old).toEqual(mapRecord({ id: ORDER_ID, prescriber_name: "Made Up" }, "med_orders")!);
    expect(old).toEqual({ id: ORDER_ID, prescribingDr: "Made Up" });
    expect(columnsOf("med_orders", [old]).sort()).toEqual(['"id"', '"prescriber_name"']);
  });

  test("a patient's mark comes back from the old name, into the new column", () => {
    const old = mapRecord({ id: PATIENT_ID, has_specialty_without_doctors: 1 }, "patients")!;
    expect(old).toEqual(mapRecord({ id: PATIENT_ID, has_specialty_without_clinicians: 1 }, "patients")!);
    expect(old.hasSpecialtyWithoutDoctors).toBe(true);
    expect(columnsOf("patients", [old]).sort()).toEqual(['"has_specialty_without_clinicians"', '"id"']);
  });

  test("a record that carries both names keeps the value under today's", () => {
    const both = mapRecord({ id: ORDER_ID, prescribing_dr: "Before", prescriber_name: "Today" }, "rx_orders")!;
    expect(both.prescribingDr).toBe("Today");
    const flipped = mapRecord({ id: ORDER_ID, prescriber_name: "Today", prescribing_dr: "Before" }, "rx_orders")!;
    expect(flipped.prescribingDr).toBe("Today");
  });

  test("an old name means nothing on another table", () => {
    // `doctor_specialty` on a person's record is their list of names, not an order's text.
    expect(COLUMN_NAMES_BEFORE_THE_CUTOVER.users).toBeUndefined();
    expect(mapRecord({ id: PATIENT_ID, prescribing_dr: "Made Up" }, "patients")).toEqual({ id: PATIENT_ID });
  });

  test("every field a restore writes is written under the column's own name", () => {
    expect(getReversedColumnMap("rx_orders")!.columns.prescribingDr).toBe("prescriber_name");
    expect(getReversedColumnMap("med_orders")!.columns.prescribingDr).toBe("prescriber_name");
    expect(getReversedColumnMap("patients")!.columns.hasSpecialtyWithoutDoctors).toBe("has_specialty_without_clinicians");
    // A field the map does not know is written in snake_case, as before.
    expect(columnsOf("patients", [{ id: PATIENT_ID, someNewField: 1 }])).toEqual(['"id"', '"some_new_field"']);
  });
});

describe("a backup's lists of specialty names", () => {
  test("are taken off the records before they are written: the database has no such column", () => {
    const person = mapRecord({ id: ORDER_ID, first_name: "Made", doctor_specialty: '["Spine","Hand & Upper Extremity"]' }, "users")!;
    const patient = mapRecord({ id: PATIENT_ID, first_name: "Made", specialties: ["Spine"] }, "patients")!;
    expect(takeSpecialtyLists("users", [person])).toEqual([{ id: ORDER_ID, names: ["Spine", "Hand & Upper Extremity"], updatedAt: undefined }]);
    expect(takeSpecialtyLists("patients", [patient])).toEqual([{ id: PATIENT_ID, names: ["Spine"], updatedAt: undefined }]);
    expect(columnsOf("users", [person]).sort()).toEqual(['"first_name"', '"id"']);
    expect(columnsOf("patients", [patient]).sort()).toEqual(['"first_name"', '"id"']);
  });

  test("a record without the list is not listed, so its person or patient keeps the rows they have", () => {
    expect(takeSpecialtyLists("users", [{ id: ORDER_ID, firstName: "Made" }])).toEqual([]);
    expect(takeSpecialtyLists("patients", [{ id: PATIENT_ID }])).toEqual([]);
    // An empty list is a list: the person or patient comes back holding nothing.
    expect(takeSpecialtyLists("patients", [{ id: PATIENT_ID, specialties: [] }])).toEqual([{ id: PATIENT_ID, names: [], updatedAt: undefined }]);
  });

  test("no other table gives up a field", () => {
    const order = { id: ORDER_ID, doctorSpecialty: "Spine", specialties: ["Spine"] };
    expect(takeSpecialtyLists("rx_orders", [order])).toEqual([]);
    expect(order).toEqual({ id: ORDER_ID, doctorSpecialty: "Spine", specialties: ["Spine"] });
  });
});
