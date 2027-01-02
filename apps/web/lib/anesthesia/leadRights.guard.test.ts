// lib/anesthesia/leadRights.guard.test.ts
// What the anesthesia lead marker gives in the record's second round, and what it never gives
// (docs/features/anesthesia/round-2/contract.md; plan D1, D22, D26).
//
// A lead is a mark an admin puts on a person for one mission. The round gives it two rights: to
// change that mission's Anesthesia settings, and, while the organization's switch is on, to
// change the drug list and the case templates. It also lets its holder take a request and hand
// one on. Each of them asks for three things at once: the marker BY NAME, current membership of
// that mission, and a mission that is not completed.
//
// This file holds that in two ways, and needs no database:
//
//   1. The rules, for one account in each state it can be in: marked and a member; the same
//      account on another mission; the mission completed; the marker taken away; gone from the
//      mission with the marker row still there; holding only a marker that is a label
//      (`surgical_lead`); holding only a planner's marker.
//   2. The code: which files name the marker or ask one of its rules (each listed with what it
//      decides), that no rule of this round counts marker rows, that every list route names its
//      list, and that nothing but taking a request connects a request to a chart.
//
// The same states against the real routes and a real database, and that an open request opens
// no chart, are in round2.db.test.ts ("the lead's rights", "asking for anesthesia").
//
// What it cannot see: the phone's code, a marker's name built at run time, and SQL in
// migrations or in the sync rules (those are held by round2SyncRules.test.ts).
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import {
  ANESTHESIA_LEAD_MARKER,
  GUARDED_LISTS,
  LEAD_EDITABLE_LISTS,
  decideListWrite,
  decideRequestMove,
  isToldAgain,
  leadsMission,
  mayChangeMissionAnesthesia,
  maySeeMissionAnesthesia,
  mayTakeRequest,
  type MissionStanding,
} from "@firstline/shared/anesthesia";

const REPO = join(import.meta.dir, "../../../..");
const WEB = join(REPO, "apps/web");

// ── 1. The rules, per state of one account ─────────────────────────────────────────────────

const STATES: Record<string, Omit<MissionStanding, "isAdmin">> = {
  "marked, a member, mission running": { markers: [ANESTHESIA_LEAD_MARKER], isCurrentMember: true, missionCompleted: false },
  "the same account on another mission": { markers: [], isCurrentMember: false, missionCompleted: false },
  "the mission is completed": { markers: [ANESTHESIA_LEAD_MARKER], isCurrentMember: true, missionCompleted: true },
  "the marker was taken away": { markers: [], isCurrentMember: true, missionCompleted: false },
  "gone from the mission, the marker row still there": { markers: [ANESTHESIA_LEAD_MARKER], isCurrentMember: false, missionCompleted: false },
  "only a surgical_lead row, a member": { markers: ["surgical_lead"], isCurrentMember: true, missionCompleted: false },
  "only a surgical_lead row, gone from the mission": { markers: ["surgical_lead"], isCurrentMember: false, missionCompleted: false },
  "only a planner's row, a member": { markers: ["planner"], isCurrentMember: true, missionCompleted: false },
};

/**
 * Everything the round lets a lead do, for an account that is no admin and holds no specialty.
 * A clinician unless said: the marker is given to any approved account.
 */
function rightsOf(state: Omit<MissionStanding, "isAdmin">, isClinician = true) {
  const standing: MissionStanding = { ...state, isAdmin: false };
  const person = { ...standing, userId: "the-account", isClinician, holdsAnesthesia: false };
  const request = { askedById: "someone-else", heldById: "another-person" };
  const staff = { ...standing, markers: [], isCurrentMember: true, missionCompleted: false, isClinician: true, holdsAnesthesia: true };
  const lists = (switchOn: boolean) =>
    GUARDED_LISTS.filter((list) => decideListWrite(list, { isAdmin: false, leadsAMission: leadsMission(standing), switchOn }).allowed);
  return {
    readSettings: maySeeMissionAnesthesia(standing),
    changeSettings: mayChangeMissionAnesthesia(standing),
    listsWithSwitchOff: lists(false),
    listsWithSwitchOn: lists(true),
    take: mayTakeRequest(person),
    giveTo: decideRequestMove("give_to", person, request, staff).allowed,
    withdraw: decideRequestMove("withdraw", person, request).allowed,
    close: decideRequestMove("close", person, request).allowed,
    toldAgain: isToldAgain(standing),
  };
}

const NOTHING = {
  readSettings: false,
  changeSettings: false,
  listsWithSwitchOff: [] as string[],
  listsWithSwitchOn: [] as string[],
  take: false,
  giveTo: false,
  withdraw: false,
  close: false,
  toldAgain: false,
};
/** A member with no marker: reads the mission's settings, and nothing else here. */
const A_MEMBER = { ...NOTHING, readSettings: true };

describe("what the anesthesia lead marker gives, state by state", () => {
  test("marked, a current member, the mission not completed: the settings, the two lists while the switch is on, the requests", () => {
    expect(rightsOf(STATES["marked, a member, mission running"])).toEqual({
      readSettings: true,
      changeSettings: true,
      listsWithSwitchOff: [],
      listsWithSwitchOn: ["drug_list", "case_templates"],
      take: true,
      giveTo: true,
      withdraw: true,
      close: true,
      toldAgain: true,
    });
  });

  test("the same lead on an account that is not a clinician: everything but taking, which puts a person on a care team", () => {
    const asClinician = rightsOf(STATES["marked, a member, mission running"]);
    const notOne = rightsOf(STATES["marked, a member, mission running"], false);
    expect(notOne).toEqual({ ...asClinician, take: false });
    // And nobody can hand them a request either: give_to asks the same rule of the named person.
    const lead = { ...STATES["marked, a member, mission running"], isAdmin: false, userId: "the-lead", isClinician: false, holdsAnesthesia: true };
    const admin = { markers: [], isCurrentMember: false, missionCompleted: false, isAdmin: true, userId: "an-admin", isClinician: true, holdsAnesthesia: false };
    expect(decideRequestMove("give_to", admin, { askedById: "someone-else", heldById: null }, lead).allowed).toBe(false);
    // No state of a non-clinician account takes a request.
    for (const state of Object.values(STATES)) expect(rightsOf(state, false).take).toBe(false);
  });

  test("of no other mission", () => {
    expect(rightsOf(STATES["the same account on another mission"])).toEqual(NOTHING);
  });

  test("when the mission is completed, the rights end; the member still reads", () => {
    expect(rightsOf(STATES["the mission is completed"])).toEqual(A_MEMBER);
  });

  test("when the marker is taken away, the rights end; the member still reads", () => {
    expect(rightsOf(STATES["the marker was taken away"])).toEqual(A_MEMBER);
  });

  test("a marker left on someone who has gone from the mission gives nothing", () => {
    expect(rightsOf(STATES["gone from the mission, the marker row still there"])).toEqual(NOTHING);
  });

  test("a marker that is only a label gives nothing: the same answers as with no marker at all", () => {
    expect(rightsOf(STATES["only a surgical_lead row, a member"])).toEqual(rightsOf(STATES["the marker was taken away"]));
    expect(rightsOf(STATES["only a surgical_lead row, a member"])).toEqual(A_MEMBER);
    expect(rightsOf(STATES["only a surgical_lead row, gone from the mission"])).toEqual(NOTHING);
  });

  test("a planner's marker gives none of the lead's rights; a planner is only told again", () => {
    expect(rightsOf(STATES["only a planner's row, a member"])).toEqual({ ...A_MEMBER, toldAgain: true });
  });

  test("a hundred rows that are not the marker are still not the marker", () => {
    const many = Array.from({ length: 100 }, (_, i) => `marker_${i}`);
    expect(rightsOf({ markers: many, isCurrentMember: true, missionCompleted: false })).toEqual(A_MEMBER);
  });

  test("the lists a lead can ever change are the drug list and the case templates", () => {
    expect([...LEAD_EDITABLE_LISTS].sort()).toEqual(["case_templates", "drug_list"]);
    expect([...GUARDED_LISTS].sort()).toEqual(["case_templates", "clearance_setting", "drug_list", "la_limit_tables"]);
    for (const list of ["la_limit_tables", "clearance_setting", "beta_features", "anesthesia_record"]) {
      expect({ list, allowed: decideListWrite(list, { isAdmin: false, leadsAMission: true, switchOn: true }).allowed }).toEqual({ list, allowed: false });
    }
  });
});

// ── 2. The code ────────────────────────────────────────────────────────────────────────────

/** Where the code of the web app and the shared package lives. */
const ROOTS = ["apps/web/app", "apps/web/lib", "apps/web/components", "apps/web/scripts", "apps/web/db/schema", "packages/shared/src", "scripts"];
/** My cases' own folders: the marker is that feature's, and its rules are held by its own tests. */
const MY_CASES = ["apps/web/lib/my-cases/", "apps/web/app/api/my-cases/", "apps/web/components/my-cases/", "packages/shared/src/my-cases/"];

/** The marker's name, and the rules and readers that decide by it. */
const TERMS = [
  "anesthesia_lead",
  "ANESTHESIA_LEAD_MARKER",
  "isAnesthesiaLead",
  "leadsMission",
  "ledMissions",
  "mayChangeMissionAnesthesia",
  "maySeeMissionAnesthesia",
  "mayTakeRequest",
  "decideRequestMove",
  "decideListWrite",
  "listWriteDecision",
  "isToldAgain",
];

/** Every file outside My cases' folders that names one of them, with what it decides. */
const NAMED: Record<string, string> = {
  "packages/shared/src/anesthesia/leadRights.ts":
    "the rules themselves: what the marker gives, asked by name, with current membership and a mission that is not completed",
  "packages/shared/src/anesthesia/listChanges.ts": "names the capacity a list change is recorded under; decides nothing",
  "packages/shared/src/anesthesia/drugSheet.ts":
    "who may read and who may keep a mission's drugs sheet: asks the rules of leadRights.ts (the marker by name, membership, a mission that is not completed) and adds the keepers setting",
  "packages/shared/src/anesthesia/listHistory.ts":
    "the words of the lists' History and of the admin's switch: reads the label's words and says in which capacity a line was made; gives no right and decides nothing",
  "packages/shared/src/anesthesia/requestViews.ts":
    "the words of a request for anesthesia: reads the label's words for its sentences and writes a label after a name; gives no right and decides nothing",
  "packages/shared/src/anesthesia/settingsPage.ts":
    "the settings page's words: puts a lead first in the team and writes the label after the name; gives no right and decides nothing",
  "apps/web/lib/anesthesia/leadStanding.ts":
    "reads the facts the rules ask for: the marker rows by name, membership through the membership module, the mission's status",
  "apps/web/lib/anesthesia/listRights.ts": "for the list gate: does the caller lead a mission today, and is the organization's switch on",
  "apps/web/lib/anesthesia/listHistory.ts":
    "who is answered the lists' History: asks the list rule for each of the two lists and passes on the capacity it names; decides nothing itself",
  "apps/web/lib/anesthesia/http.ts": "the list gate: passes the list's name and the caller to the list rule",
  "apps/web/lib/anesthesia/missionSettings.ts": "who may read and who may change a mission's Anesthesia settings",
  "apps/web/lib/anesthesia/requests.ts": "who may move a request, and who is told when one is asked or passed up",
  "apps/web/lib/anesthesia/leadNotice.ts": "tells a newly marked lead once; gives no right and reads none",
  "apps/web/lib/demo/myCasesSample.ts": "the demo's made-up markers: one seeded anesthesia lead on a mission; a row of made-up data, decides nothing",
  "apps/web/lib/demo/anesthesiaListHistorySample.ts":
    "the demo's three sample lines of the lists' history: two say they were made in the lead's capacity; rows of made-up data, decides nothing",
  "apps/web/lib/anesthesia/service.ts": "writes the lead's mission on a line of the lists' history; decides nothing",
  "apps/web/app/api/anesthesia/drug-list/route.ts": "tells admins when the save was a lead's; the gate before it decided",
  "apps/web/app/api/anesthesia/templates/route.ts": "tells admins when the save was a lead's; the gate before it decided",
  "apps/web/components/adminDashboard/sections/missions/cases/MissionCasesDialog.tsx":
    "the admin's dialog of My cases where planners and leads are marked; the server decides who may",
  "apps/web/components/patient-chart/cases/PatientCasesSection.tsx":
    "shows My cases' planning controls on a chart to a planner or lead; My cases' server rules decide",
};

function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name === "testing" || name === "__fixtures__" || name === "__tests__") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx|mts|mjs)$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(path);
  }
  return out;
}

/** The identifiers and the texts of a file's code: comments never count. */
function wordsIn(text: string, fileName: string): Set<string> {
  const file = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const words = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) words.add(node.text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return words;
}

/** Code without its comments. */
function withoutComments(text: string, fileName: string): string {
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, fileName.endsWith("x") ? ts.LanguageVariant.JSX : ts.LanguageVariant.Standard, text);
  let out = "";
  for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (token === ts.SyntaxKind.SingleLineCommentTrivia || token === ts.SyntaxKind.MultiLineCommentTrivia) continue;
    out += scanner.getTokenText();
  }
  return out;
}
const codeOf = (path: string) => withoutComments(readFileSync(path, "utf8"), path);
const web = (path: string) => codeOf(join(WEB, path));

describe("the counter", () => {
  test("a name in code counts; a comment and a longer word do not", () => {
    expect(wordsIn('const a = r.role === "anesthesia_lead";', "probe.ts").has("anesthesia_lead")).toBe(true);
    expect(wordsIn("if (mine.isAnesthesiaLead) go();", "probe.ts").has("isAnesthesiaLead")).toBe(true);
    expect(wordsIn("// anesthesia_lead\n/* leadsMission */ const b = 1;", "probe.ts").has("anesthesia_lead")).toBe(false);
    expect(wordsIn('const c = row["anesthesia_leads_edit_lists"]; const d = x.anesthesiaLeadsEditLists;', "probe.ts").has("anesthesia_lead")).toBe(false);
    expect(withoutComments("// roles.some\nconst b = 1; /* hasPlanner */ const c = 2;", "probe.ts")).toBe("\nconst b = 1;  const c = 2;");
  });
});

describe("who names the marker, outside My cases' folders", () => {
  const found: string[] = [];
  for (const root of ROOTS) {
    for (const path of sourceFiles(join(REPO, root))) {
      const file = relative(REPO, path);
      if (MY_CASES.some((folder) => file.startsWith(folder))) continue;
      const words = wordsIn(readFileSync(path, "utf8"), path);
      if (TERMS.some((term) => words.has(term))) found.push(file);
    }
  }

  test("every such file is on the list, and the list names no other", () => {
    expect(found.sort()).toEqual(Object.keys(NAMED).sort());
  });

  test("each line says what the file decides", () => {
    for (const [file, decides] of Object.entries(NAMED)) {
      expect({ file, exists: existsSync(join(REPO, file)), said: decides.length > 20 }).toEqual({ file, exists: true, said: true });
    }
  });

  test("the Beta switch, the limit table's and the clearance setting's own code never ask for the marker", () => {
    for (const file of [
      "apps/web/lib/betaFeatures.ts",
      "apps/web/app/api/admin/POST/beta-features/route.ts",
      "apps/web/app/api/anesthesia/limit-table/route.ts",
      "apps/web/app/api/anesthesia/clearance-setting/route.ts",
      "apps/web/lib/org/surgeryClearance.ts",
    ]) {
      expect({ file, exists: existsSync(join(REPO, file)), named: found.includes(file) }).toEqual({ file, exists: true, named: false });
    }
  });

  test("the chart rule never asks for the marker, and never reads a request", () => {
    const chartRule = [
      ...sourceFiles(join(WEB, "lib/patient")).filter((p) => /chartAccess/.test(p)),
      ...sourceFiles(join(REPO, "packages/shared/src/care-team")),
    ];
    expect(chartRule.length).toBeGreaterThan(3);
    for (const path of chartRule) {
      const file = relative(REPO, path);
      const code = codeOf(path);
      expect({ file, marker: found.includes(file) }).toEqual({ file, marker: false });
      expect({ file, request: /anesthesiaRequests|anesthesia_requests|anesthesia_request_events/.test(code) }).toEqual({ file, request: false });
    }
  });
});

describe("no rule of this round counts marker rows", () => {
  const ours = [...sourceFiles(join(WEB, "lib/anesthesia")), ...sourceFiles(join(WEB, "app/api/anesthesia"))];

  test("nothing asks whether an account has some marker, or goes through a gate that does", () => {
    // `.roles.some(...)` and its kin answer "has any row"; My cases' own gates count any row too.
    const counting = /\.roles\s*\.\s*(some|find|findIndex|every|length)\b|\bhasPlanner\b|\bcanWriteMission\b|\bloadWritableScope\b|\bloadReadableScope\b|\bassertCanWrite\b|\bplannersOf\b/;
    // My cases' picture of the caller (`actorOf` of its scope file) carries "is a lead" as a flag
    // that asks for no membership: no file of the record takes it from there.
    const theirActor = /import\s*\{[^}]*\bactorOf\b[^}]*\}\s*from\s*"@\/lib\/my-cases/;
    for (const path of ours) {
      const code = codeOf(path);
      expect({ file: relative(WEB, path), counts: counting.test(code) }).toEqual({ file: relative(WEB, path), counts: false });
      expect({ file: relative(WEB, path), theirActor: theirActor.test(code) }).toEqual({ file: relative(WEB, path), theirActor: false });
    }
  });

  test("the one reader of marker rows keeps their names, and asks the membership module", () => {
    const standing = web("lib/anesthesia/leadStanding.ts");
    // The rows of one account, as names: never a count, never a boolean.
    expect(standing.replace(/\s/g, "")).toContain("scope.roles.filter((r)=>r.userId===who.userId).map((r)=>String(r.role))");
    expect((standing.match(/\bisMissionMember\s*\(/g) ?? []).length).toBe(2);
    expect(standing.replace(/\s/g, "")).toContain("eq(missionRoles.role,ANESTHESIA_LEAD_MARKER)");
    expect(standing).not.toMatch(/team_members|teamMembers/);
  });

  test("My cases' reading rule is asked only after ours, in one place", () => {
    const callers = ours.filter((path) => /\bcanReadMission\s*\(/.test(codeOf(path))).map((path) => relative(WEB, path));
    expect(callers).toEqual(["lib/anesthesia/leadStanding.ts"]);
    const standing = web("lib/anesthesia/leadStanding.ts");
    const body = standing.slice(standing.indexOf("export async function seenMission"));
    const own = body.indexOf("maySeeMissionAnesthesia(");
    const theirs = body.indexOf("canReadMission(");
    expect(own).toBeGreaterThan(0);
    expect(theirs).toBeGreaterThan(own);
    // Both must hold: neither lets someone through the other refused.
    expect(body.slice(own, theirs)).toContain("return null");
  });

  test("the rule for a lead names all three conditions", () => {
    const rules = codeOf(join(REPO, "packages/shared/src/anesthesia/leadRights.ts")).replace(/\s/g, "");
    expect(rules).toContain("returns.markers.includes(ANESTHESIA_LEAD_MARKER)&&s.isCurrentMember&&!s.missionCompleted;");
    expect(rules).toContain("exportconstANESTHESIA_LEAD_MARKER='anesthesia_lead';");
    expect(leadsMission({ markers: [ANESTHESIA_LEAD_MARKER], isCurrentMember: true, missionCompleted: false })).toBe(true);
  });
});

describe("the gates on the routes", () => {
  const LIST_ROUTES: Record<string, string> = {
    "app/api/anesthesia/drug-list/route.ts": "drug_list",
    "app/api/anesthesia/templates/route.ts": "case_templates",
    "app/api/anesthesia/limit-table/route.ts": "la_limit_tables",
    "app/api/anesthesia/clearance-setting/route.ts": "clearance_setting",
  };

  test("every list route names its own list to the gate, and no other file uses the gate", () => {
    for (const [file, list] of Object.entries(LIST_ROUTES)) {
      const calls = web(file).match(/listWriteGate\([^)]*\)/g) ?? [];
      expect({ file, calls }).toEqual({ file, calls: [`listWriteGate(request, "${list}")`] });
    }
    const users = sourceFiles(join(WEB, "app"))
      .filter((path) => /\blistWriteGate\s*\(/.test(codeOf(path)))
      .map((path) => relative(WEB, path));
    expect(users.sort()).toEqual(Object.keys(LIST_ROUTES).sort());
  });

  test("the gate asks for the feature first, then the list rule with the list's name", () => {
    const http = web("lib/anesthesia/http.ts");
    const gate = http.slice(http.indexOf("export async function listWriteGate"), http.indexOf("export async function mayOpen"));
    expect(gate.indexOf("featureGate(request)")).toBeGreaterThan(0);
    expect(gate.indexOf("listWriteDecision(list, gate.session)")).toBeGreaterThan(gate.indexOf("featureGate(request)"));
    expect(gate).not.toContain("isAdmin");
    // The switch is read from the database on every save: no cache in between.
    const rights = web("lib/anesthesia/listRights.ts");
    expect(rights).toContain("organizationProfile.anesthesiaLeadsEditLists");
    expect(rights).not.toMatch(/getOrgProfile|cache|memo/i);
  });

  test("every new route asks for its caller and for the feature", () => {
    const routes: Record<string, Record<string, string[]>> = {
      "app/api/anesthesia/mission-settings/route.ts": { GET: ["readGate(request)", "isBetaFeatureEnabled("], PUT: ["featureGate(request)"] },
      "app/api/anesthesia/requests/route.ts": { GET: ["featureGate(request)"], POST: ["featureGate(request)"] },
      "app/api/anesthesia/requests/[id]/route.ts": { GET: ["featureGate(request)"], PATCH: ["featureGate(request)"] },
    };
    for (const [file, handlers] of Object.entries(routes)) {
      const code = web(file);
      const exported = (code.match(/export async function (\w+)/g) ?? []).map((m) => m.replace("export async function ", ""));
      expect({ file, exported: exported.sort() }).toEqual({ file, exported: Object.keys(handlers).sort() });
      for (const [method, needs] of Object.entries(handlers)) {
        const start = code.indexOf(`export async function ${method}`);
        const next = code.indexOf("export async function", start + 1);
        const body = code.slice(start, next === -1 ? undefined : next);
        for (const need of needs) expect({ file, method, need, has: body.includes(need) }).toEqual({ file, method, need, has: true });
      }
    }
  });

  test("a mission's settings are changed in one place, which asks the rule inside its transaction", () => {
    const settings = web("lib/anesthesia/missionSettings.ts");
    const save = settings.slice(settings.indexOf("export async function saveMissionSettings"));
    expect(save.indexOf("db.transaction(")).toBeGreaterThan(0);
    expect(save.indexOf("mayChangeMissionAnesthesia(seen.standing)")).toBeGreaterThan(save.indexOf("seenMission(tx"));
    const writers = [...sourceFiles(join(WEB, "lib")), ...sourceFiles(join(WEB, "app"))]
      .filter((path) => /\.(insert|update|delete)\(missionAnesthesiaSettings\)/.test(codeOf(path)))
      .map((path) => relative(WEB, path))
      // My cases' "Copy settings from" may copy the row (its own commit); nothing else writes it.
      .filter((file) => !file.startsWith("lib/my-cases/") && !file.startsWith("lib/demo/") && !file.startsWith("lib/backup/") && !file.startsWith("lib/testAccounts/"));
    expect(writers).toEqual(["lib/anesthesia/missionSettings.ts"]);
  });
});

describe("a request and a chart", () => {
  test("nothing but taking a request, or being given one, puts someone on a care team here", () => {
    const ours = sourceFiles(join(WEB, "lib/anesthesia"));
    const adders = ours.filter((path) => /\baddCareTeamPlace\s*\(/.test(codeOf(path))).map((path) => relative(WEB, path));
    expect(adders).toEqual(["lib/anesthesia/requests.ts"]);
    const requests = web("lib/anesthesia/requests.ts");
    expect((requests.match(/\baddCareTeamPlace\s*\(/g) ?? []).length).toBe(1);
    expect((requests.match(/\bgivePlace\s*\(/g) ?? []).length).toBe(3); // its definition, take, give_to
    // No file of the record writes the care-team table or a chart grant in any other way.
    for (const path of ours) {
      const code = codeOf(path);
      const file = relative(WEB, path);
      expect({ file, grants: /chartAccessGrants|chart_access_grants/.test(code) }).toEqual({ file, grants: false });
      if (file !== "lib/anesthesia/requests.ts") {
        expect({ file, careTeam: /\.(insert|update|delete)\(patientCareTeam\)/.test(code) }).toEqual({ file, careTeam: false });
      }
    }
    // In requests.ts the table is only ever updated to remove a place: never an insert.
    expect(requests).not.toMatch(/\.insert\(patientCareTeam\)/);
    expect((requests.match(/\.update\(patientCareTeam\)/g) ?? []).length).toBe(1);
  });

  test("asking, reading, withdrawing and closing give no place", () => {
    const requests = web("lib/anesthesia/requests.ts");
    const move = requests.slice(requests.indexOf("export async function moveRequest"), requests.indexOf("export async function settleRequestsClosedByCase"));
    const branch = (name: string) => {
      const start = move.indexOf(`case "${name}":`);
      const rest = move.slice(start + 1);
      const end = rest.search(/case "\w+":/);
      return rest.slice(0, end === -1 ? undefined : end);
    };
    expect(branch("take")).toContain("givePlace(");
    expect(branch("give_to")).toContain("givePlace(");
    for (const name of ["give_back", "withdraw", "close"]) expect({ name, gives: branch(name).includes("givePlace(") }).toEqual({ name, gives: false });
    const ask = requests.slice(requests.indexOf("export async function askForAnesthesia"), requests.indexOf("async function givePlace"));
    expect(ask).not.toContain("givePlace(");
    expect(ask).not.toContain("addCareTeamPlace(");
  });
});
