// The surgical lead marker is meant as a label (docs/features/anesthesia, round 2: leads are
// visible on a mission). An admin marks a member of a mission as its surgical lead; the web
// shows the label after the name. No rule, gate, query, sync rule or notice names it.
//
// THIS TEST DOES NOT SHOW THAT THE MARKER GIVES NO RIGHT. It shows that nothing names it.
//
// Whoever reads the marker has to name it: the stored value `surgical_lead`, or its name in
// code. This test reads the text of the files (comments included) and holds three things:
//
//   1. The files that decide who may plan, who reads and changes a mission's list, who may
//      open a chart or an anesthesia record, who is told, who is signed in, what a phone is
//      sent and what a demo allows never name it. Nor does any phone file yet.
//   2. Every other source file that names it is on the list below, with what it does with it.
//      A new reader fails the test until someone adds it here, where a reviewer sees it.
//   3. The one listed file that sits beside a gate (who may be marked) names it a known
//      number of times.
//
// What it cannot see: a rule that counts every marker row of a person without asking which
// marker it is. Such a rule does not name the marker, so it passes here whatever it gives.
// Two do today, written when every marker was a planner's or an anesthesia lead's: who reads
// and changes a mission's list (canReadMission in lib/my-cases/scope.ts) and the parameters of
// the sync rules' case_list_mission and case_drafts. To them a surgical lead's row counts like
// the other two, so the marker is not yet only a label: see the open items in
// lib/my-cases/surgicalLead.db.test.ts. The rule for who may be marked is tested there too.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = join(import.meta.dir, "..");
const REPO = join(WEB, "..", "..");
const NAMES_IT = /surgical_lead|surgicalLead/gi;
const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs|sql|ya?ml|go)$/;
const SKIP_DIRS = new Set(["node_modules", ".next", ".turbo", "public", "coverage", "dist", "build", "out", "ios", "android"]);
const isTest = (file: string) => /\.(test|spec)\.[a-z]+$/.test(file) || file.includes("/__tests__/") || file.includes("/testing/");

function filesUnder(path: string, out: string[] = []): string[] {
  if (!existsSync(path)) return out;
  if (statSync(path).isFile()) return SOURCE.test(path) ? [...out, path] : out;
  for (const name of readdirSync(path)) {
    if (SKIP_DIRS.has(name) || name.startsWith(".")) continue;
    const full = join(path, name);
    if (statSync(full).isDirectory()) filesUnder(full, out);
    else if (SOURCE.test(name)) out.push(full);
  }
  return out;
}
const rel = (file: string) => relative(REPO, file);
const mentions = (file: string) => (readFileSync(file, "utf8").match(NAMES_IT) ?? []).length;

/** Every other source file that names the marker, and what it does with it. */
const MAY_NAME_IT: Record<string, string> = {
  "packages/shared/src/my-cases/api.ts": "The list of a mission's markers, and the copy preview's field for last time's names.",
  "packages/shared/src/my-cases/missionRoleLabels.ts": "Its words, and that it is shown as a label after a name.",
  "apps/web/lib/my-cases/settings.ts": "Who may be marked: takes the value, refuses someone who is not on the mission, names last time's in the copy preview.",
  "apps/web/components/adminDashboard/sections/missions/cases/MissionCasesDialog.tsx": "The block where an admin sets it, offering the mission's members only.",
  "apps/web/lib/demo/myCasesSample.ts": "The demo's made-up clinic: one seeded surgical lead on the Amman mission.",
};

/** The listed file beside a gate: the value in the rule for who may be marked, twice in the
 * validator (the check and its message), twice in the copy preview (the field and the filter). */
const BESIDE_A_GATE = { file: "apps/web/lib/my-cases/settings.ts", mentions: 5 };

/** Where rights are decided: none of these may name the marker. */
const RIGHTS: Array<{ what: string; path: string; atLeast: number }> = [
  { what: "the planning rule and the rest of My cases' shared code", path: "packages/shared/src/my-cases", atLeast: 10 },
  { what: "My cases on the server (who reads and changes a list, drafts, calls, notices, the sweep)", path: "apps/web/lib/my-cases", atLeast: 15 },
  { what: "mission membership", path: "apps/web/lib/missions", atLeast: 2 },
  { what: "every route", path: "apps/web/app/api", atLeast: 300 },
  { what: "the anesthesia record's rules", path: "packages/shared/src/anesthesia", atLeast: 20 },
  { what: "the anesthesia record on the server", path: "apps/web/lib/anesthesia", atLeast: 5 },
  { what: "the chart rule", path: "packages/shared/src/care-team", atLeast: 8 },
  { what: "chart access on the server", path: "apps/web/lib/patient", atLeast: 8 },
  { what: "stored files", path: "apps/web/lib/storage", atLeast: 5 },
  { what: "who is told", path: "apps/web/lib/NotificationService.ts", atLeast: 1 },
  { what: "out-of-app delivery", path: "apps/web/lib/delivery", atLeast: 2 },
  { what: "the session", path: "apps/web/lib/dal.ts", atLeast: 1 },
  { what: "sign-in", path: "apps/web/lib/auth.ts", atLeast: 1 },
  { what: "the request gate", path: "apps/web/proxy.ts", atLeast: 1 },
  { what: "the demo's policy", path: "apps/web/lib/demo/policy.ts", atLeast: 1 },
  { what: "the tables, their migrations and triggers", path: "apps/web/db", atLeast: 100 },
  { what: "what a phone is sent", path: "apps/powersync-server", atLeast: 1 },
  { what: "the phone app (it shows nothing of the marker before its own phase)", path: "apps/mobile/src", atLeast: 500 },
  { what: "the command line", path: "apps/cli/src", atLeast: 10 },
  { what: "the notifications server", path: "apps/notifications-server", atLeast: 5 },
];

describe("no rule names the surgical lead marker", () => {
  test("no file that decides a right names it", () => {
    for (const area of RIGHTS) {
      const files = filesUnder(join(REPO, area.path)).filter((file) => !isTest(file) && !(rel(file) in MAY_NAME_IT));
      // The walk found the files: a moved folder must not turn this into a test of nothing.
      expect(`${area.what}: ${files.length >= area.atLeast}`).toBe(`${area.what}: true`);
      const naming = files.filter((file) => mentions(file) > 0).map(rel);
      expect({ area: area.what, naming }).toEqual({ area: area.what, naming: [] });
    }
  });

  test("every other source file that names it is listed, with what it does with it", () => {
    const roots = ["apps/web", "apps/mobile/src", "apps/cli/src", "apps/powersync-server", "apps/notifications-server", "packages/shared/src"];
    const naming = roots
      .flatMap((root) => filesUnder(join(REPO, root)))
      .filter((file) => !isTest(file) && mentions(file) > 0)
      .map(rel)
      .sort();
    expect(naming).toEqual(Object.keys(MAY_NAME_IT).sort());
    for (const why of Object.values(MAY_NAME_IT)) expect(why.length).toBeGreaterThan(20);
  });

  test("the file that says who may be marked names it only where it is listed", () => {
    expect(mentions(join(REPO, BESIDE_A_GATE.file))).toBe(BESIDE_A_GATE.mentions);
  });
});
