// Anesthesia round 2 in the lists that name tables one by one
// (docs/features/anesthesia/round-2/contract.md, "Backup, export, delete, demo"): backup and
// restore, demo spaces and the reset, the test-account removal plan. Read from the code, no
// database. A new column on one of these tables fails here until its column map has it.
import { describe, expect, test } from "bun:test";
import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { ROUND2_ENTRY_TABLES } from "@firstline/shared/anesthesia";
import * as schema from "@/db/schema";
import { TABLE_COLUMN_MAPS, TABLE_RESTORE_ORDER } from "@/lib/backup/columnMaps";
import {
  ANESTHESIA_BACKUP_TABLES,
  ANESTHESIA_ROUND2_BACKUP_TABLES,
  SERVER_ONLY_BACKUP_TABLES,
  backupTablesFor,
} from "@/lib/backup/tables";
import { KEEP_TABLES, WIPE_TABLES } from "@/lib/demo/resetPlan";
import { SPACE_TABLES, parentsFirst } from "@/lib/demo/spaces";
import { AUTHORED_CASE_TABLES, TABLE_DECISIONS } from "@/lib/testAccounts/removalPlan";

const TABLES: Record<string, PgTable> = {
  case_infusion_steps: schema.caseInfusionSteps,
  case_handoffs: schema.caseHandoffs,
  anesthesia_requests: schema.anesthesiaRequests,
  anesthesia_request_events: schema.anesthesiaRequestEvents,
  mission_anesthesia_settings: schema.missionAnesthesiaSettings,
  anesthesia_list_changes: schema.anesthesiaListChanges,
  mission_drug_sheet_rows: schema.missionDrugSheetRows,
  mission_drug_sheet_changes: schema.missionDrugSheetChanges,
};
const NAMES = Object.keys(TABLES);
const columnsOf = (table: PgTable) => Object.values(getTableColumns(table)).map((c) => c.name);
const camel = (name: string) => name.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

describe("anesthesia round 2 in the side lists", () => {
  test("the eight tables are the ones the schema has, each with a primary key named id", () => {
    for (const [name, table] of Object.entries(TABLES)) {
      expect(getTableName(table)).toBe(name);
      const id = getTableColumns(table).id;
      expect(`${name}: ${id?.primary}`).toBe(`${name}: true`);
    }
  });

  test("every table but the lists' history has the demo space column", () => {
    for (const [name, table] of Object.entries(TABLES)) {
      expect(`${name}: ${columnsOf(table).includes("demo_space")}`).toBe(`${name}: ${name !== "anesthesia_list_changes"}`);
    }
  });

  test("account links clear and keep the name; a patient's rows go with the patient", () => {
    for (const [name, table] of Object.entries(TABLES)) {
      for (const fk of getTableConfig(table).foreignKeys) {
        const ref = fk.reference();
        const parent = getTableName(ref.foreignTable);
        const column = ref.columns[0].name;
        if (parent === "users") expect(`${name}.${column}: ${fk.onDelete}`).toBe(`${name}.${column}: set null`);
        if (parent === "patients") expect(`${name}.${column}: ${fk.onDelete}`).toBe(`${name}.${column}: cascade`);
      }
    }
    const onDelete = (table: PgTable, column: string) =>
      getTableConfig(table).foreignKeys.find((fk) => fk.reference().columns[0].name === column)?.onDelete;
    // A mission deleted: its settings and its sheet go; a request keeps its row.
    expect(onDelete(schema.missionAnesthesiaSettings, "mission_id")).toBe("cascade");
    expect(onDelete(schema.missionDrugSheetRows, "mission_id")).toBe("cascade");
    expect(onDelete(schema.missionDrugSheetChanges, "mission_id")).toBe("cascade");
    expect(onDelete(schema.anesthesiaRequests, "mission_id")).toBe("set null");
    // A case deleted: the request that it closed keeps its row; a paper page keeps its photo.
    expect(onDelete(schema.anesthesiaRequests, "case_id")).toBe("set null");
    expect(onDelete(schema.patientMedia, "case_id")).toBe("set null");
    // A history goes with its parent.
    expect(onDelete(schema.anesthesiaRequestEvents, "request_id")).toBe("cascade");
    expect(onDelete(schema.missionDrugSheetChanges, "row_id")).toBe("cascade");
  });

  test("backup: the two entry tables with the record's, the other six in their own list, all server-only", () => {
    for (const name of ROUND2_ENTRY_TABLES) expect(ANESTHESIA_BACKUP_TABLES as readonly string[]).toContain(name);
    expect([...ANESTHESIA_ROUND2_BACKUP_TABLES].sort()).toEqual(NAMES.filter((n) => !(ROUND2_ENTRY_TABLES as readonly string[]).includes(n)).sort());
    for (const name of NAMES) {
      expect(SERVER_ONLY_BACKUP_TABLES as readonly string[]).toContain(name);
      expect(backupTablesFor("full")).toContain(name);
    }
    // Parents first, so a restore in list order finds them.
    const at = (name: string) => (ANESTHESIA_ROUND2_BACKUP_TABLES as readonly string[]).indexOf(name);
    expect(at("anesthesia_requests")).toBeLessThan(at("anesthesia_request_events"));
    expect(at("mission_drug_sheet_rows")).toBeLessThan(at("mission_drug_sheet_changes"));
  });

  test("column maps: every column but demo_space, by its own name; jsonb columns are read as text", () => {
    for (const [name, table] of Object.entries(TABLES)) {
      const map = TABLE_COLUMN_MAPS[name];
      expect(`${name}: ${!!map}`).toBe(`${name}: true`);
      const wanted = columnsOf(table).filter((c) => c !== "demo_space");
      expect(`${name}: ${Object.keys(map.columns).sort().join(",")}`).toBe(`${name}: ${[...wanted].sort().join(",")}`);
      for (const column of wanted) expect(map.columns[column]).toBe(camel(column));
      const jsonb = Object.values(getTableColumns(table)).filter((c) => c.columnType === "PgJsonb").map((c) => camel(c.name));
      expect(`${name}: ${[...(map.jsonTextColumns ?? [])].sort().join(",")}`).toBe(`${name}: ${jsonb.sort().join(",")}`);
    }
  });

  test("column maps: the new columns of tables that were there", () => {
    expect(TABLE_COLUMN_MAPS.surgical_cases.columns).toMatchObject({ kind: "kind", short_kind: "shortKind" });
    expect(TABLE_COLUMN_MAPS.patient_media.columns).toMatchObject({ case_id: "caseId" });
    expect(TABLE_COLUMN_MAPS.organization_profile.columns).toMatchObject({ anesthesia_leads_edit_lists: "anesthesiaLeadsEditLists" });
  });

  test("restore order: after what each table points at", () => {
    const at = (name: string) => {
      const i = TABLE_RESTORE_ORDER.indexOf(name);
      expect(`${name}: ${i >= 0}`).toBe(`${name}: true`);
      return i;
    };
    for (const name of NAMES) expect(TABLE_RESTORE_ORDER.filter((t) => t === name)).toHaveLength(1);
    for (const [name, table] of Object.entries(TABLES)) {
      for (const fk of getTableConfig(table).foreignKeys) {
        const parent = getTableName(fk.reference().foreignTable);
        if (parent === name || !TABLE_RESTORE_ORDER.includes(parent)) continue;
        expect(`${parent} before ${name}: ${at(parent) < at(name)}`).toBe(`${parent} before ${name}: true`);
      }
    }
    // A paper page names its case: cases come back before photos.
    expect(at("surgical_cases")).toBeLessThan(at("patient_media"));
  });

  test("demo spaces: every table but the lists' history; the reset wipes all eight", () => {
    for (const name of NAMES) {
      expect(`${name}: ${(SPACE_TABLES as readonly string[]).includes(name)}`).toBe(`${name}: ${name !== "anesthesia_list_changes"}`);
      expect(WIPE_TABLES as readonly string[]).toContain(name);
      expect(KEEP_TABLES as readonly string[]).not.toContain(name);
    }
    // A copy writes a parent before the rows that point at it.
    const order = parentsFirst([
      { table: "anesthesia_request_events", parent: "anesthesia_requests" },
      { table: "anesthesia_requests", parent: "surgical_cases" },
      { table: "mission_drug_sheet_changes", parent: "mission_drug_sheet_rows" },
      { table: "case_infusion_steps", parent: "surgical_cases" },
      { table: "case_handoffs", parent: "surgical_cases" },
    ]);
    const at = (name: string) => order.indexOf(name as (typeof order)[number]);
    expect(at("surgical_cases")).toBeLessThan(at("anesthesia_requests"));
    expect(at("anesthesia_requests")).toBeLessThan(at("anesthesia_request_events"));
    expect(at("mission_drug_sheet_rows")).toBeLessThan(at("mission_drug_sheet_changes"));
  });

  test("test-account removal: a decision per table; the two entry tables go by their author", () => {
    for (const name of NAMES) expect(`${name}: ${!!TABLE_DECISIONS[name]}`).toBe(`${name}: true`);
    for (const name of ROUND2_ENTRY_TABLES) {
      expect(AUTHORED_CASE_TABLES as readonly string[]).toContain(name);
      expect(TABLE_DECISIONS[name].how).toBe("with-patient");
    }
    expect(TABLE_DECISIONS.anesthesia_requests.how).toBe("with-patient");
    expect(TABLE_DECISIONS.anesthesia_request_events).toMatchObject({ how: "with-parent", via: "anesthesia_requests" });
  });
});
