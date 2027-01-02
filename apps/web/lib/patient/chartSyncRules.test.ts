// Which charts reach which phones, read from the PowerSync sync rules as text
// (apps/powersync-server/config/sync-rules.yaml; plan docs/features/chart-access-sync.md).
// Doctors get chart rows only through `chart` (one bucket per chart, from patient_access);
// triage and admins through the shared buckets (sync_scope 'all'); everyone approved gets the
// slim patient list. A row several buckets send keeps only the newest copy, whole, so each
// table's query in `chart` must equal its query in the shared bucket except for the bucket key.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { resolve } from "path";
import { PATIENT_LIST_COLUMNS, PATIENT_LIST_FIELDS } from "@firstline/shared/patient-dashboard";

const RULES = readFileSync(resolve(import.meta.dir, "../../../powersync-server/config/sync-rules.yaml"), "utf8");

/** Shared buckets that hold every chart, for sync_scope 'all'. */
const ALL_CHART_BUCKETS = ["reference_data", "medication_orders", "chart_media", "clinical_lists", "anesthesia_record"];

type Query = { table: string; source: string; columns: string; where: string };

/** The text of one bucket definition, comment lines left out. */
function bucket(name: string): string {
  const start = RULES.indexOf(`\n  ${name}:\n`);
  expect(start).toBeGreaterThan(-1);
  const rest = RULES.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z_]+:\n/);
  return (next < 0 ? rest : rest.slice(0, next + 1))
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");
}

function parameters(name: string): string {
  return bucket(name).split(/\n\s+data:\n/)[0].replace(/\s+/g, " ");
}

function dataQueries(name: string): Query[] {
  const data = bucket(name).split(/\n\s+data:\n/)[1] ?? "";
  return `\n${data}`
    .split(/\n\s+- SELECT\s/)
    .slice(1)
    .map((q) => {
      const flat = q.replace(/\s+/g, " ").trim();
      const m = /^(.*) FROM ([a-z_]+)(?: AS ([a-z_]+))? WHERE (.*)$/.exec(flat);
      if (!m) throw new Error(`can't read: ${flat.slice(0, 80)}`);
      return { columns: m[1], source: m[2], table: m[3] ?? m[2], where: m[4] };
    });
}

const bucketNames = [...RULES.matchAll(/\n {2}([a-z_]+):\n/g)].map((m) => m[1]);
const chart = dataQueries("chart");
const shared = ALL_CHART_BUCKETS.flatMap((b) => dataQueries(b).map((q) => ({ ...q, bucket: b })));

describe("chart-scoped sync rules", () => {
  test("the chart bucket is chosen per patient from patient_access, for the requesting user", () => {
    expect(parameters("chart")).toContain(
      "SELECT patient_id FROM patient_access WHERE user_id = request.user_id()",
    );
  });

  test("the shared chart buckets go to sync_scope 'all' only (triage and admins)", () => {
    for (const name of ALL_CHART_BUCKETS) {
      const p = parameters(name);
      expect(`${name}: ${p}`).toContain("FROM sync_scope WHERE user_id = request.user_id() AND scope = 'all'");
      expect(`${name}: ${p}`).not.toContain("FROM users");
    }
  });

  test("chart sends exactly what the shared chart buckets send, with the same columns and filters", () => {
    const key = (q: Query) => q.table;
    expect(chart.map(key).sort()).toEqual(shared.map(key).sort());
    for (const s of shared) {
      const c = chart.find((q) => q.table === s.table)!;
      expect({ table: s.table, columns: c.columns }).toEqual({ table: s.table, columns: s.columns });
      // The shared buckets leave demo visitors' rows out (`demo_space IS NULL`); a chart bucket
      // is per patient, and patient_access already keeps a visitor to their own space
      // (docs/features/demo-per-visitor.md).
      const sharedRest = s.where
        .replace(/^bucket\.[a-z_]+ = '[a-z]+'/, "")
        .replace(/ AND demo_space IS NULL$/, "");
      const idColumn = s.table === "patients" ? "id" : "patient_id";
      expect({ table: s.table, where: c.where }).toEqual({
        table: s.table,
        where: `${idColumn} = bucket.patient_id${sharedRest}`,
      });
    }
  });

  test("every table sent by several buckets lists the same columns everywhere", () => {
    const byTable = new Map<string, Set<string>>();
    for (const name of bucketNames) {
      for (const q of dataQueries(name)) {
        const set = byTable.get(q.table) ?? new Set<string>();
        set.add(q.columns.replace(/\s+/g, " "));
        byTable.set(q.table, set);
      }
    }
    const differing = [...byTable.entries()].filter(([, cols]) => cols.size > 1).map(([t]) => t);
    expect(differing).toEqual([]);
  });

  test("no bucket every approved account gets sends chart rows", () => {
    // Buckets with the `authorized = true` rule (every approved account) and no per-user key.
    const everyone = bucketNames.filter((n) => parameters(n).includes("authorized = true"));
    expect(everyone.sort()).toEqual([
      "case_list",
      "demo_case_list",
      "demo_org",
      "demo_space",
      "org_reference",
      "staff_directory",
    ]);
    const chartTables = new Set(chart.map((q) => q.table));
    for (const name of everyone) {
      for (const q of dataQueries(name)) {
        expect(`${name}/${q.table}: ${chartTables.has(q.table)}`).toBe(`${name}/${q.table}: false`);
      }
    }
  });

  test("the patient list: the shared list columns and has_telegram, into its own table", () => {
    const list = dataQueries("org_reference").find((q) => q.table === "patient_list");
    expect(list?.source).toBe("patients");
    const telegram = /,\s*iif\([^)]*\) AS has_telegram$/;
    expect(list!.columns).toMatch(telegram);
    const plain = list!.columns.replace(telegram, "").split(",").map((c) => c.trim());
    // Every list column but the specialties: since the cutover those are rows of their own,
    // sent beside the list to the same accounts (the phone joins them to the list row).
    expect([...plain].sort()).toEqual(
      PATIENT_LIST_FIELDS.filter((f) => f !== "specialties").map((f) => PATIENT_LIST_COLUMNS[f]).sort(),
    );
    const held = dataQueries("org_reference").find((q) => q.table === "patient_specialties");
    expect(held?.columns.replace(/\s+/g, " ")).toBe("id, patient_id, specialty_id, position");
    expect(held?.where).toBe("bucket.org_id = 'org' AND demo_space IS NULL");
    // No contact details and no clinical record on the list.
    for (const c of ["phone", "email", "telegram_chat_id", "diagnosis", "dob", "mrn"]) {
      expect(plain).not.toContain(c);
    }
  });
});
