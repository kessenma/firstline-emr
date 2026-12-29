// Anesthesia round 2 on phones (docs/features/anesthesia/round-2/contract.md, Sync), read as
// text from the sync rules: which table is in which bucket, with which columns and filter, and
// to whom. A phone gets exactly what these queries select.
//
// The two entry tables (drips, the handoff) go where case_doses goes and nowhere wider. A
// mission's requests and its drugs sheet go to its current members and to admins, nobody else:
// no marker brings them. The three histories are in no rule.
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
/** The current members of a mission, one bucket per mission: the only way into anesthesia_mission. */
const MEMBERSHIP =
  "SELECT mission_id FROM team_members WHERE user_id = request.user_id() AND kind = 'mission' AND left_at IS NULL AND mission_id IS NOT NULL AND demo_space IS NULL";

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

  test("requests and the sheet: by mission in the two buckets, with the filters case calls have", () => {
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

  // The web routes give a mission's request queue to its current members and to admins, nobody
  // else. The bucket must not give more: a marker row (planner, anesthesia lead) outlives a
  // membership, so the bucket reads no marker at all. If this fails because a query over
  // mission_roles came back, someone who left would get patients' requests again: take it out.
  test("anesthesia_mission asks membership only: current members, no marker table", () => {
    expect(parameters("anesthesia_mission")).toEqual([MEMBERSHIP]);
    expect(code(bucket("anesthesia_mission"))).not.toMatch(/mission_roles/);
    // Membership is asked exactly as My cases asks it; the marker query beside it is not taken.
    expect(parameters("case_list_mission")[0]).toBe(MEMBERSHIP);
    expect(parameters("case_list_mission").length).toBe(2);
    expect(parameters("case_list_mission")[1]).toMatch(/ FROM mission_roles /);
    // No bucket of this feature reads a marker.
    for (const name of ["anesthesia_mission", "anesthesia_mission_admin", "org_reference", "demo_space"]) {
      expect(`${name}: ${/mission_roles/.test(parameters(name).join(" "))}`).toBe(`${name}: false`);
    }
    // And none of this feature's tables rides in a My cases bucket, where a marker still counts.
    for (const table of [...ROUND2_ENTRY_TABLES, ...Object.keys(SENT)]) {
      expect(`${table}: ${of(table).map((q) => q.bucket).filter((b) => /^case_|^demo_case_/.test(b))}`).toBe(`${table}: `);
    }
  });

  test("the other buckets ask who gets them as their My cases twins do", () => {
    const sameBut = (q: string, from: string, to: string) => q.replace(from, to);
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

  // Who a parameter query answers, worked out from its text for one made-up account: its rows in
  // team_members and mission_roles are given, and the query's WHERE is read condition by
  // condition. A form this reader does not know throws, so a new kind of filter fails here
  // until someone looks at it.
  describe("who the three mission buckets answer, from the queries' own text", () => {
    const ME = "account-1";
    const MISSION = "mission-1";
    type Row = Record<string, string | null>;
    const memberRow = (leftAt: string | null): Row => ({ user_id: ME, kind: "mission", mission_id: MISSION, left_at: leftAt, demo_space: null });
    const markerRow = (role: string): Row => ({ user_id: ME, mission_id: MISSION, scope_key: MISSION, role, demo_space: null });

    function splitTop(text: string, word: "AND" | "OR"): string[] {
      const parts: string[] = [];
      let depth = 0;
      let start = 0;
      for (let i = 0; i < text.length; i++) {
        if (text[i] === "(") depth++;
        if (text[i] === ")") depth--;
        if (depth === 0 && text.startsWith(` ${word} `, i)) {
          parts.push(text.slice(start, i));
          start = i + word.length + 2;
        }
      }
      return [...parts, text.slice(start)].map((p) => p.trim());
    }
    function holds(condition: string, row: Row): boolean {
      const c = condition.trim();
      if (c.startsWith("(") && c.endsWith(")")) return splitTop(c.slice(1, -1), "OR").some((part) => holds(part, row));
      let m = /^([a-z_]+) = request\.user_id\(\)$/.exec(c);
      if (m) return row[m[1]] === ME;
      m = /^([a-z_]+) = '([^']*)'$/.exec(c);
      if (m) return row[m[1]] === m[2];
      m = /^([a-z_]+) IS NULL$/.exec(c);
      if (m) return row[m[1]] === null;
      m = /^([a-z_]+) IS NOT NULL$/.exec(c);
      if (m) return row[m[1]] !== null && row[m[1]] !== undefined;
      throw new Error(`a condition this test cannot read: ${c}`);
    }
    /** How many parameter queries of the bucket answer this account. */
    function answers(name: string, rows: { team_members: Row[]; mission_roles: Row[] }): number {
      return parameters(name).filter((query) => {
        const m = /^SELECT [a-z_]+ FROM (team_members|mission_roles) WHERE (.*)$/.exec(query);
        if (!m) throw new Error(`a parameter query this test cannot read: ${query}`);
        return rows[m[1] as "team_members" | "mission_roles"].some((row) => splitTop(m[2], "AND").every((c) => holds(c, row)));
      }).length;
    }
    const BUCKETS = ["case_list_mission", "case_drafts", "anesthesia_mission"] as const;
    const reach = (rows: { team_members: Row[]; mission_roles: Row[] }) => BUCKETS.map((b) => `${b} ${answers(b, rows)}`).join(", ");

    // `surgical_lead` is a marker another branch adds: a label that gives no right. It is not
    // in MISSION_ROLES here, so the test names it itself.
    test("a marker that is only a label, on someone who is not a member, matches no parameter query", () => {
      const nothing = "case_list_mission 0, case_drafts 0, anesthesia_mission 0";
      expect(reach({ team_members: [], mission_roles: [markerRow("surgical_lead")] })).toBe(nothing);
      // The same for someone who left, and for any marker nobody has named.
      expect(reach({ team_members: [memberRow("2026-12-01T00:00:00Z")], mission_roles: [markerRow("surgical_lead")] })).toBe(nothing);
      expect(reach({ team_members: [], mission_roles: [markerRow("a_marker_added_later")] })).toBe(nothing);
      // Neither does the label add anything for a current member.
      expect(reach({ team_members: [memberRow(null)], mission_roles: [markerRow("surgical_lead")] })).toBe(
        reach({ team_members: [memberRow(null)], mission_roles: [] }),
      );
    });

    test("the anesthesia bucket: every current member, no ex-member, whatever the marker", () => {
      for (const role of [null, "planner", "anesthesia_lead", "surgical_lead"]) {
        const markers = role ? [markerRow(role)] : [];
        expect(`${role}: ${answers("anesthesia_mission", { team_members: [memberRow(null)], mission_roles: markers })}`).toBe(`${role}: 1`);
        expect(`${role}: ${answers("anesthesia_mission", { team_members: [memberRow("2026-12-01T00:00:00Z")], mission_roles: markers })}`).toBe(`${role}: 0`);
        expect(`${role}: ${answers("anesthesia_mission", { team_members: [], mission_roles: markers })}`).toBe(`${role}: 0`);
      }
    });

    // The reader is not blind: the two markers that give rights do match in My cases' buckets,
    // for a member and for someone who left (My cases' own rule, held by its own test).
    test("a planner's or an anesthesia lead's marker still brings the case list and the drafts", () => {
      for (const role of ["planner", "anesthesia_lead"]) {
        expect(reach({ team_members: [], mission_roles: [markerRow(role)] })).toBe("case_list_mission 1, case_drafts 1, anesthesia_mission 0");
        expect(reach({ team_members: [memberRow(null)], mission_roles: [markerRow(role)] })).toBe("case_list_mission 2, case_drafts 1, anesthesia_mission 1");
      }
      expect(reach({ team_members: [memberRow(null)], mission_roles: [] })).toBe("case_list_mission 1, case_drafts 0, anesthesia_mission 1");
      // A row of another account, or of a demo visitor's space, answers nobody here.
      expect(reach({ team_members: [{ ...memberRow(null), user_id: "someone-else" }], mission_roles: [{ ...markerRow("planner"), demo_space: "space-1" }] })).toBe(
        "case_list_mission 0, case_drafts 0, anesthesia_mission 0",
      );
    });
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
