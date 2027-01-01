// Who reads a mission's marker rows (`mission_roles`), and what each reader decides from them.
//
// A marker is a row an admin writes for one person on one mission. Two markers plan
// (PLANNING_MISSION_ROLES in @firstline/shared/my-cases); any other is a label. A reader that
// decides something from "this person holds a marker" has to ask which marker: it names one, or
// it asks the shared list. This test keeps the list of readers, so a new one is seen in review:
//
//   1. Every source file of the web app and the shared package that reads or writes the table,
//      or reads a scope's rows on the server, is listed below with what it does.
//   2. In the two server files that decide from the rows, every read of them is counted.
//   3. The one place that asks "does this person hold a marker here" asks the shared list.
//
// The sync rules read the same table for what a phone is sent; they are not covered here.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { MISSION_ROLES, PLANNING_MISSION_ROLES, isPlanningMissionRole } from "@firstline/shared/my-cases";

const WEB = join(import.meta.dir, "..", "..");
const REPO = join(WEB, "..", "..");
const SOURCE = /\.(ts|tsx)$/;
const SKIP_DIRS = new Set(["node_modules", ".next", ".turbo", "public", "coverage", "dist", "build", "out"]);
const isTest = (file: string) => /\.(test|spec)\.[a-z]+$/.test(file) || file.includes("/__tests__/") || file.includes("/testing/");

function filesUnder(path: string, out: string[] = []): string[] {
  if (!existsSync(path)) return out;
  for (const name of readdirSync(path)) {
    if (SKIP_DIRS.has(name) || name.startsWith(".")) continue;
    const full = join(path, name);
    if (statSync(full).isDirectory()) filesUnder(full, out);
    else if (SOURCE.test(name)) out.push(full);
  }
  return out;
}
const rel = (file: string) => relative(REPO, file);
const text = (file: string) => readFileSync(file, "utf8");

/** The table, by its name in SQL or in the schema. */
const THE_TABLE = /\bmission_roles\b|\bmissionRoles\b/;
/** A scope's or a settings answer's rows, read on the server. */
const A_SCOPES_ROWS = /\.roles\b/g;

/** Every reader and writer, and what it does with the rows. "decides" marks the two that give or refuse something. */
const READERS: Record<string, string> = {
  "apps/web/db/schema/myCases.ts": "The table itself.",
  "apps/web/lib/my-cases/scope.ts": "decides: loads a mission's rows; who plans (names the marker), who reads and changes the list (asks the shared list), who is told, who sees birth dates (names the marker).",
  "apps/web/lib/my-cases/settings.ts": "decides: who may be marked; hands the rows to the settings answer; names each marker in the copy preview.",
  "apps/web/lib/anesthesia/listFacts.ts": "No decision: the lead's label after the name of the person charting, on the theatre list's line (leadLabelOf). No case is answered or left out because of a row.",
  "apps/web/lib/my-cases/sweep.ts": "The reminder sweep: missions that have a planner (names the marker).",
  "apps/web/lib/anesthesia/leadStanding.ts":
    "The anesthesia record's second round: hands a person's marker names on one mission to the pure rules, and lists the missions an account leads (names the marker, anesthesia_lead, and asks current membership and a mission that is not completed).",
  "apps/web/lib/anesthesia/leadNotice.ts": "Finds the row of a new anesthesia lead (names the marker) to tell that person once. Decides nothing.",
  "apps/web/lib/demo/myCasesSample.ts": "The demo's made-up markers.",
  "apps/web/lib/demo/seed.ts": "Writes the demo's made-up markers.",
  "apps/web/lib/demo/resetPlan.ts": "A table list: what a demo reset clears.",
  "apps/web/lib/demo/spaces.ts": "Table lists: what a demo visitor's copy holds.",
  "apps/web/lib/testAccounts/missionShape.ts": "Writes a planner for a set of test accounts.",
  "apps/web/lib/testAccounts/removalPlan.ts": "A table list: what goes with a removed test account.",
  "apps/web/lib/backup/columnMaps.ts": "A table list for backups.",
  "apps/web/lib/backup/restoreService.ts": "A table list for restores.",
  "apps/web/lib/backup/tables.ts": "A table list for backups.",
};

/** Reads of a scope's rows in the server files that decide from them (comments included). */
const ROW_READS: Record<string, number> = {
  "apps/web/lib/my-cases/scope.ts": 3,
  "apps/web/lib/my-cases/settings.ts": 4,
};

describe("who reads a mission's marker rows", () => {
  test("the markers that plan are two of the mission's markers", () => {
    expect([...PLANNING_MISSION_ROLES]).toEqual(["planner", "anesthesia_lead"]);
    for (const role of PLANNING_MISSION_ROLES) expect(MISSION_ROLES as readonly string[]).toContain(role);
    const labels = MISSION_ROLES.filter((role) => !isPlanningMissionRole(role));
    expect(labels.length).toBeGreaterThan(0);
    for (const role of ["", "admin", "lead", null, undefined, 3]) expect(isPlanningMissionRole(role)).toBe(false);
  });

  test("every file that reads or writes the table is listed, with what it does", () => {
    const roots = [join(WEB, "app"), join(WEB, "lib"), join(WEB, "components"), join(WEB, "db", "schema"), join(WEB, "hooks"), join(REPO, "packages", "shared", "src")];
    const files = roots.flatMap((root) => filesUnder(root)).filter((file) => !isTest(file));
    expect(files.length).toBeGreaterThan(1500);
    const serverSide = (file: string) => rel(file).startsWith("apps/web/lib/") || rel(file).startsWith("apps/web/app/api/");
    const found = files.filter((file) => THE_TABLE.test(text(file)) || (serverSide(file) && /\.roles\b/.test(text(file)) && /my-cases/.test(rel(file)))).map(rel).sort();
    expect(found).toEqual(Object.keys(READERS).sort());
  });

  test("the files that decide from the rows read them this often", () => {
    for (const [file, reads] of Object.entries(ROW_READS)) {
      expect({ file, reads: (text(join(REPO, file)).match(A_SCOPES_ROWS) ?? []).length }).toEqual({ file, reads });
    }
  });

  test("holding a marker counts for reading a mission's list only through the shared list", () => {
    const scope = text(join(REPO, "apps/web/lib/my-cases/scope.ts"));
    const start = scope.indexOf("export async function canReadMission");
    const rule = scope.slice(start, scope.indexOf("\n}\n", start));
    expect(start).toBeGreaterThan(-1);
    expect(rule).toContain("scope.roles.some(");
    expect(rule).toContain("isPlanningMissionRole(r.role)");
    // Changing the list is the same rule, not a second one.
    expect(scope).toContain("export const canWriteMission = canReadMission;");
    // Nowhere else on the server is a person looked up in the rows without a marker's name
    // beside the lookup: the planning rule's own read names the two markers on its next lines.
    const lookups = scope.split("\n").filter((line) => /roles\.(some|filter|find|every)\(/.test(line) && /userId === session\.userId/.test(line));
    expect(lookups.map((line) => line.trim())).toEqual([
      "const mine = scope.roles.filter((r) => r.userId === session.userId);",
      "if (scope.roles.some((r) => r.userId === session.userId && isPlanningMissionRole(r.role))) return true;",
    ]);
  });
});
