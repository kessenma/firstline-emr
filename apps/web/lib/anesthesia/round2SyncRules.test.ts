// Anesthesia round 2 on phones (docs/features/anesthesia/round-2/contract.md, Sync), read as
// text from the sync rules: which table is in which bucket, with which columns and filter, and
// to whom. A phone gets exactly what these queries select.
//
// The two entry tables (drips, the handoff) go where case_doses goes and nowhere wider. The
// mission-keyed tables reach exactly the people the matching My cases table reaches: their
// buckets carry My cases' parameter queries word for word. The three histories are in no rule.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { resolve } from "path";
import { getTableColumns } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { ROUND2_ENTRY_TABLES } from "@firstline/shared/anesthesia";
import * as schema from "@/db/schema";

const RULES = readFileSync(resolve(import.meta.dir, "../../../powersync-server/config/sync-rules.yaml"), "utf8");

const code = (text: string) =>
  text
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");

const bucketNames = [...code(RULES).matchAll(/\n {2}([a-z_]+):\n/g)].map((m) => m[1]);

function bucket(name: string): string {
  const start = RULES.indexOf(`\n  ${name}:\n`);
  expect(start).toBeGreaterThan(-1);
  const rest = RULES.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z_]+:\n/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

/** The parameter queries of a bucket, as one line each. */
function parameters(name: string): string[] {
  const head = code(bucket(name)).split(/\n\s+data:\n/)[0];
  const body = head.split(/\n\s+parameters:\n/)[1] ?? "";
  return `\n${body}`
    .split(/\n\s+- /)
    .slice(1)
    .map((q) => q.replace(/\s+/g, " ").trim());
}

interface Query {
  bucket: string;
  table: string;
  client: string;
  columns: string[];
  where: string;
}
function dataQueries(name: string): Query[] {
  const data = code(bucket(name)).split(/\n\s+data:\n/)[1] ?? "";
  return `\n${data}`
    .split(/\n\s+- SELECT /)
    .slice(1)
    .map((q) => {
      const flat = q.replace(/\s+/g, " ").trim();
      const m = /^(.*?) FROM ([a-z_.]+)(?: AS ([a-z_]+))? WHERE (.*)$/.exec(flat)!;
      return {
        bucket: name,
        columns: m[1].split(",").map((c) => c.trim()).sort(),
        table: m[2],
        client: m[3] ?? m[2],
        where: m[4],
      };
    });
}
const ALL = bucketNames.flatMap((name) => dataQueries(name));
const of = (table: string) => ALL.filter((q) => q.table === table);
const columnsOf = (table: PgTable) =>
  Object.values(getTableColumns(table))
    .map((c) => c.name)
    .filter((n) => n !== "demo_space")
    .sort();

/** The mission-keyed tables that reach phones, and the three that never do. */
const SENT: Record<string, PgTable> = {
  mission_anesthesia_settings: schema.missionAnesthesiaSettings,
  anesthesia_requests: schema.anesthesiaRequests,
  mission_drug_sheet_rows: schema.missionDrugSheetRows,
};
const SERVER_ONLY = ["anesthesia_request_events", "anesthesia_list_changes", "mission_drug_sheet_changes"];

describe("anesthesia round 2 on phones (sync rules)", () => {
  test("reads the rules", () => {
    expect(bucketNames).toContain("anesthesia_mission");
    expect(bucketNames).toContain("anesthesia_mission_admin");
    expect(ALL.length).toBeGreaterThan(100);
  });

  test("drips and the handoff go where doses go, and nowhere wider", () => {
    const doses = of("case_doses").map((q) => `${q.bucket}: ${q.where}`);
    expect(of("case_doses").map((q) => q.bucket)).toEqual(["anesthesia_record", "chart"]);
    for (const table of ROUND2_ENTRY_TABLES) {
      expect(of(table).map((q) => `${q.bucket}: ${q.where}`)).toEqual(doses);
    }
    expect(of("case_infusion_steps")[0].columns).toEqual(columnsOf(schema.caseInfusionSteps));
    expect(of("case_handoffs")[0].columns).toEqual(columnsOf(schema.caseHandoffs));
  });

  test("the kind of a case rides with the full case row, and with the slim row of every case list", () => {
    const full = ALL.filter((q) => q.table === "surgical_cases" && q.client === "surgical_cases");
    expect(full.map((q) => q.bucket)).toEqual(["anesthesia_record", "chart"]);
    for (const q of full) {
      expect(q.columns).toEqual(columnsOf(schema.surgicalCases));
      expect(q.columns).toContain("kind");
      expect(q.columns).toContain("short_kind");
    }
    // The slim list of My cases (client table case_list), so a short case can be marked on
    // the Theatre list without another change of the rules.
    const slim = ALL.filter((q) => q.table === "surgical_cases" && q.client === "case_list");
    expect(slim.map((q) => q.bucket)).toEqual(["case_list", "case_list_mission", "case_list_admin", "demo_case_list"]);
    for (const q of slim) {
      expect(`${q.bucket}: ${q.columns.includes("kind")} ${q.columns.includes("short_kind")}`).toBe(`${q.bucket}: true true`);
    }
  });

  test("a paper page's case rides with the photo's row, in both buckets that send photos", () => {
    const media = of("patient_media");
    expect(media.map((q) => q.bucket)).toEqual(["chart_media", "chart"]);
    for (const q of media) expect(q.columns).toEqual(columnsOf(schema.patientMedia));
  });

  test("the settings: every mission's row to every approved account, as My cases' settings", () => {
    expect(of("mission_anesthesia_settings").map((q) => `${q.bucket}: ${q.where}`)).toEqual([
      "org_reference: bucket.org_id = 'org' AND demo_space IS NULL",
      "demo_space: demo_space = bucket.space",
    ]);
    // My cases sends mission_case_settings the same way, from a bucket of the same people.
    expect(of("mission_case_settings").map((q) => q.where)).toEqual([
      "bucket.cases_id = 'cases' AND demo_space IS NULL",
      "demo_space = bucket.space",
    ]);
  });

  test("requests and the sheet: a mission's rows to its people and to admins, as case calls", () => {
    for (const table of ["anesthesia_requests", "mission_drug_sheet_rows"]) {
      expect(of(table).map((q) => `${q.bucket}: ${q.where}`)).toEqual([
        "org_reference: bucket.org_id = 'org' AND scope_key = 'org' AND demo_space IS NULL",
        "anesthesia_mission: mission_id = bucket.mission_id AND demo_space IS NULL",
        "anesthesia_mission_admin: bucket.cases_id = 'cases' AND mission_id IS NOT NULL AND demo_space IS NULL",
        "demo_space: demo_space = bucket.space",
      ]);
    }
    // The filters case_calls has in My cases' four buckets, in the same order.
    expect(of("case_calls").map((q) => q.where)).toEqual([
      "bucket.cases_id = 'cases' AND scope_key = 'org' AND demo_space IS NULL",
      "mission_id = bucket.mission_id AND demo_space IS NULL",
      "bucket.cases_id = 'cases' AND mission_id IS NOT NULL AND demo_space IS NULL",
      "demo_space = bucket.space",
    ]);
  });

  // Word for word, the marker filter included. If this fails because case_list_mission has no
  // filter on `role` (or another one), the two buckets no longer reach the same people: a
  // marker that is only a label would bring a mission's case list and not its requests. Give
  // both the same filter; do not loosen this test.
  test("each bucket asks who gets it exactly as its My cases twin does", () => {
    const sameBut = (q: string, from: string, to: string) => q.replace(from, to);
    expect(parameters("anesthesia_mission")).toEqual(parameters("case_list_mission"));
    expect(parameters("anesthesia_mission").length).toBe(2);
    expect(parameters("anesthesia_mission_admin")).toEqual(parameters("case_list_admin"));
    expect(parameters("demo_space")).toEqual(parameters("demo_case_list"));
    // org_reference and case_list: every approved account of the organization, under another
    // constant name.
    expect(parameters("org_reference")).toEqual(
      parameters("case_list").map((q) => sameBut(q, "'cases' as cases_id", "'org' as org_id")),
    );
    expect(parameters("org_reference")).toEqual([
      "SELECT 'org' as org_id FROM users WHERE id = request.user_id() AND authorized = true AND demo_space IS NULL",
    ]);
  });

  // The two markers that give rights are named, so a marker that is only a label (or one added
  // later) is left out until someone names it here and in the rules. Not read from
  // MISSION_ROLES on purpose: that list may grow by a label.
  test("a marker counts only when it is planner or anesthesia_lead: a label brings nothing", () => {
    expect(parameters("anesthesia_mission")).toEqual([
      "SELECT mission_id FROM team_members WHERE user_id = request.user_id() AND kind = 'mission' AND left_at IS NULL AND mission_id IS NOT NULL AND demo_space IS NULL",
      "SELECT mission_id FROM mission_roles WHERE user_id = request.user_id() AND mission_id IS NOT NULL AND demo_space IS NULL AND (role = 'planner' OR role = 'anesthesia_lead')",
    ]);
    // The service refuses an OR whose sides use different parameters, which is what the filter
    // becomes without its parentheses.
    expect(bucket("anesthesia_mission")).toMatch(/\n\s+AND \(role = 'planner' OR role = 'anesthesia_lead'\)\n/);
    // No other bucket of this feature reads a marker.
    for (const name of ["anesthesia_mission_admin", "org_reference", "demo_space"]) {
      expect(`${name}: ${/mission_roles/.test(parameters(name).join(" "))}`).toBe(`${name}: false`);
    }
  });

  test("every query lists exactly the columns of its table, the same in every bucket", () => {
    for (const [table, drizzle] of Object.entries(SENT)) {
      const queries = of(table);
      expect(queries.length).toBeGreaterThan(1);
      for (const q of queries) {
        expect(`${q.bucket}/${table}: ${q.columns.join(",")}`).toBe(`${q.bucket}/${table}: ${columnsOf(drizzle).join(",")}`);
      }
    }
  });

  test("the two new buckets send nothing else", () => {
    for (const name of ["anesthesia_mission", "anesthesia_mission_admin"]) {
      expect(dataQueries(name).map((q) => q.table).sort()).toEqual(["anesthesia_requests", "mission_drug_sheet_rows"]);
    }
  });

  test("the histories stay on the server: no rule names them", () => {
    for (const table of SERVER_ONLY) {
      expect(`${table}: ${new RegExp(`\\b${table}\\b`).test(code(RULES))}`).toBe(`${table}: false`);
    }
    // The switch for leads is a column of the organization's profile, which no rule sends.
    expect(code(RULES)).not.toMatch(/anesthesia_leads_edit_lists/);
    expect(code(RULES)).not.toMatch(/FROM\s+organization_profile\b/);
  });

  test("single-table queries: no JOIN, ORDER BY, LIMIT or subquery in the new ones", () => {
    const mine = [...ROUND2_ENTRY_TABLES, ...Object.keys(SENT)].flatMap((t) => of(t));
    expect(mine.length).toBe(4 + 2 + 4 + 4);
    for (const q of mine) {
      expect(q.where).not.toMatch(/\b(JOIN|ORDER BY|LIMIT|GROUP BY|SELECT)\b/i);
      expect(q.columns).not.toContain("*");
      expect(q.columns).not.toContain("demo_space");
    }
  });
});
