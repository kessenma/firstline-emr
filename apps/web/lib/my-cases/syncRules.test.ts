// My cases on phones (docs/features/my-cases/contract.md, Sync): the case_list, case_drafts,
// case_drafts_admin and demo_case_list buckets, read as text. A phone gets exactly what these
// queries select.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { resolve } from "path";
import { getTableColumns } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import * as schema from "@/db/schema";

const RULES = readFileSync(resolve(import.meta.dir, "../../../powersync-server/config/sync-rules.yaml"), "utf8");

function bucket(name: string): string {
  const start = RULES.indexOf(`\n  ${name}:\n`);
  expect(start).toBeGreaterThan(-1);
  const rest = RULES.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z_]+:\n/);
  return next < 0 ? rest : rest.slice(0, next + 1);
}
const code = (text: string) =>
  text
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");

interface Query {
  table: string;
  client: string;
  columns: string[];
  where: string;
}
function dataQueries(text: string): Query[] {
  const data = code(text).split(/\n\s+data:\n/)[1] ?? "";
  return `\n${data}`
    .split(/\n\s+- SELECT /)
    .slice(1)
    .map((q) => {
      const flat = q.replace(/\s+/g, " ").trim();
      const m = /^(.*?) FROM ([a-z_]+)(?: AS ([a-z_]+))? WHERE (.*)$/.exec(flat)!;
      return {
        columns: m[1].split(",").map((c) => c.trim()).sort(),
        table: m[2],
        client: m[3] ?? m[2],
        where: m[4],
      };
    });
}
/** Every parameter query of the rules file, as one line each, with its bucket. */
function parameterQueries(): Array<{ bucket: string; query: string }> {
  const names = [...code(RULES).matchAll(/\n {2}([a-z_]+):\n/g)].map((m) => m[1]);
  return names.flatMap((name) => {
    const head = code(bucket(name)).split(/\n\s+data:\n/)[0];
    const body = head.split(/\n\s+parameters:\n/)[1] ?? "";
    return `\n${body}`
      .split(/\n\s+- /)
      .slice(1)
      .map((q) => ({ bucket: name, query: q.replace(/\s+/g, " ").trim() }));
  });
}
/** The two markers that give rights. A marker that is only a label is never named here. */
const MARKERS_THAT_COUNT = "AND (role = 'planner' OR role = 'anesthesia_lead')";

const columnsOf = (table: PgTable) =>
  Object.values(getTableColumns(table))
    .map((c) => c.name)
    .filter((n) => n !== "demo_space")
    .sort();

const FULL: Record<string, PgTable> = {
  case_assignments: schema.caseAssignments,
  case_calls: schema.caseCalls,
  mission_case_settings: schema.missionCaseSettings,
  mission_roles: schema.missionRoles,
  mission_local_staff: schema.missionLocalStaff,
  case_list_drafts: schema.caseListDrafts,
  case_room_teams: schema.caseRoomTeams,
  team_members: schema.teamMembers,
};
const SLIM = [
  "id", "patient_id", "mission_id", "operation", "hospital", "status", "planned_on", "room",
  "list_position", "planned_minutes", "standby", "confirmed_at", "confirmed_by_name",
  "cancelled_at", "cancelled_by_name", "cancel_reason", "created_by_id", "created_at", "updated_at",
  // Round 2 (Q38).
  "started_at", "ended_at",
  // Anesthesia round 2: a short case (a block, a line, help with an airway) is marked on the
  // list. `kind` is `operation` for every case made before; no screen reads the two yet.
  "kind", "short_kind",
].sort();

describe("My cases on phones (sync rules)", () => {
  const list = dataQueries(bucket("case_list"));
  const mission = dataQueries(bucket("case_list_mission"));
  const admin = dataQueries(bucket("case_list_admin"));
  const demo = dataQueries(bucket("demo_case_list"));
  const drafts = dataQueries(bucket("case_drafts"));
  const draftsAdmin = dataQueries(bucket("case_drafts_admin"));
  const all = () => [...list, ...mission, ...admin, ...demo, ...drafts, ...draftsAdmin];

  test("case_list: the organization's own list and every mission's small tables, rows without a space", () => {
    expect(list.map((q) => q.client).sort()).toEqual(
      ["case_list", "case_assignments", "case_calls", "case_room_teams", "mission_case_settings", "mission_roles", "mission_local_staff", "team_members"].sort(),
    );
    const where = Object.fromEntries(list.map((q) => [q.client, q.where]));
    // Round 2 (Q24): a mission's cases go only to its members (case_list_mission) and admins.
    expect(where.case_list).toBe("bucket.cases_id = 'cases' AND mission_id IS NULL AND demo_space IS NULL");
    for (const c of ["case_assignments", "case_calls", "case_room_teams"]) {
      expect(where[c]).toBe("bucket.cases_id = 'cases' AND scope_key = 'org' AND demo_space IS NULL");
    }
    for (const c of ["mission_case_settings", "mission_roles", "mission_local_staff", "team_members"]) {
      expect(where[c]).toBe("bucket.cases_id = 'cases' AND demo_space IS NULL");
    }
    expect(bucket("case_list")).toContain("WHERE id = request.user_id() AND authorized = true AND demo_space IS NULL");
  });

  test("case_list_mission: a mission's cases to its current members, planners and anesthesia leads", () => {
    const b = bucket("case_list_mission");
    expect(b).toContain("SELECT mission_id FROM team_members");
    expect(b).toContain("WHERE user_id = request.user_id() AND kind = 'mission' AND left_at IS NULL");
    expect(b).toContain("SELECT mission_id FROM mission_roles");
    expect(parameterQueries().filter((q) => q.bucket === "case_list_mission").map((q) => q.query)).toEqual([
      "SELECT mission_id FROM team_members WHERE user_id = request.user_id() AND kind = 'mission' AND left_at IS NULL AND mission_id IS NOT NULL AND demo_space IS NULL",
      `SELECT mission_id FROM mission_roles WHERE user_id = request.user_id() AND mission_id IS NOT NULL AND demo_space IS NULL ${MARKERS_THAT_COUNT}`,
    ]);
    expect(mission.map((q) => q.client).sort()).toEqual(["case_assignments", "case_calls", "case_list", "case_room_teams"]);
    for (const q of mission) expect(q.where).toBe("mission_id = bucket.mission_id AND demo_space IS NULL");
  });

  test("case_list_admin: every mission's cases to admins", () => {
    expect(bucket("case_list_admin")).toContain("FROM admins");
    expect(admin.map((q) => q.client).sort()).toEqual(["case_assignments", "case_calls", "case_list", "case_room_teams"]);
    for (const q of admin) expect(q.where).toBe("bucket.cases_id = 'cases' AND mission_id IS NOT NULL AND demo_space IS NULL");
  });

  test("the slim list is the contract's columns of surgical_cases, under its own client table", () => {
    for (const q of all().filter((x) => x.client === "case_list")) {
      expect(q.table).toBe("surgical_cases");
      expect(q.columns).toEqual(SLIM);
    }
    const columns = columnsOf(schema.surgicalCases);
    for (const c of SLIM) expect(columns).toContain(c);
  });

  test("every other query lists exactly the columns of its table (demo_space never)", () => {
    for (const q of all()) {
      if (q.client === "case_list") continue;
      expect(`${q.client}: ${q.columns.join(",")}`).toBe(`${q.client}: ${columnsOf(FULL[q.table]!).join(",")}`);
    }
  });

  test("drafts go to the mission's planners and anesthesia lead, and to admins", () => {
    expect(bucket("case_drafts")).toContain("SELECT scope_key FROM mission_roles");
    expect(parameterQueries().filter((q) => q.bucket === "case_drafts").map((q) => q.query)).toEqual([
      `SELECT scope_key FROM mission_roles WHERE user_id = request.user_id() AND demo_space IS NULL ${MARKERS_THAT_COUNT}`,
    ]);
    expect(drafts.map((q) => q.where)).toEqual(["scope_key = bucket.scope_key AND demo_space IS NULL"]);
    expect(bucket("case_drafts_admin")).toContain("FROM admins");
    expect(draftsAdmin.map((q) => q.where)).toEqual(["bucket.drafts_id = 'drafts' AND demo_space IS NULL"]);
  });

  // A marker row brings rows to a phone only when it is a planner's or an anesthesia lead's.
  // The two are named, so a marker that is only a label, or one added later, is left out
  // until it is named in the rules and here. Not read from MISSION_ROLES on purpose: that
  // list may grow by a label. The parentheses are needed: the sync service refuses an OR
  // whose two sides use different parameters, which is what the filter is without them.
  test("every parameter query that reads the markers names the two that give rights", () => {
    const reading = parameterQueries().filter((q) => /\bmission_roles\b/.test(q.query));
    // Only My cases' two buckets read the markers. The anesthesia bucket (anesthesia_mission)
    // goes to current members only and must not read them: its own test says why.
    expect(reading.map((q) => q.bucket).sort()).toEqual(["case_drafts", "case_list_mission"]);
    for (const q of reading) {
      expect(`${q.bucket}: ${q.query.endsWith(` ${MARKERS_THAT_COUNT}`)}`).toBe(`${q.bucket}: true`);
      expect(`${q.bucket}: ${q.query.split("role =").length - 1}`).toBe(`${q.bucket}: 2`);
    }
    // The marker rows themselves still go to every approved account, whatever they say:
    // a label is shown, it only opens nothing.
    expect(list.find((q) => q.client === "mission_roles")?.where).toBe("bucket.cases_id = 'cases' AND demo_space IS NULL");
  });

  test("a visitor's space: the same tables plus drafts, rows of their space only", () => {
    expect(demo.map((q) => q.client).sort()).toEqual([...list.map((q) => q.client), "case_list_drafts"].sort());
    for (const q of demo) expect(q.where).toBe("demo_space = bucket.space");
    expect(bucket("demo_case_list")).toContain("demo_space IS NOT NULL");
  });

  test("the same table sends the same columns in every bucket", () => {
    const byClient = new Map<string, Set<string>>();
    for (const q of all()) {
      const s = byClient.get(q.client) ?? new Set<string>();
      s.add(q.columns.join(","));
      byClient.set(q.client, s);
    }
    for (const [client, lists] of byClient) expect(`${client}: ${lists.size}`).toBe(`${client}: 1`);
  });
});
