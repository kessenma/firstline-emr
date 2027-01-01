// Every route that applies the chart rule writes the record of chart access.
//
// The chart rule (chartAccess.ts) reaches routes through a few shared checks. The recording
// checks below write the record themselves once they let a request through (recordChartUse in
// chartAccessRecord.ts: a read as an open, anything else as a change), so a route that uses
// one of them cannot forget. For every route file under app/api, and every other server file:
//
// - a call to a recording check passes;
// - each use of a check that records nothing (the bare rule, the join prompt check, the facts
//   loader, a recording check told the route records itself) needs a write of the record in
//   the same file (recordChartAccess or recordChartUse), one per such use;
// - anything else is listed below with the reason.
//
// The list is held to the files too: an entry for a file that is gone, or that passes by
// itself, fails. Source-level on purpose, like routeCallers.guard.test.ts: replacing modules
// for a walk over every route would last for the whole test run. The answers themselves are
// tested per route in chartAccessRoutes.test.ts.
import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const webRoot = join(import.meta.dir, "..", "..");

/** Checks that apply the chart rule and write the record when they let a request through. */
const RECORDING_CHECKS: { name: string; definedIn: string }[] = [
  { name: "denyUnlessChartAccess", definedIn: "lib/patient/chartAccessDb.ts" },
  { name: "checkPatientAccess", definedIn: "lib/clinical/access.ts" },
  { name: "mayOpen", definedIn: "lib/anesthesia/http.ts" },
  { name: "denyUnlessCallAccess", definedIn: "lib/video-call-access.ts" },
  { name: "canViewMediaInDb", definedIn: "lib/storage/mediaAccessDb.ts" },
];

/** Uses of the chart rule that record nothing by themselves. */
const BARE =
  /\b(?:checkChartAccess|checkWithJoinPrompt|denyWithJoinPrompt|loadChartFacts|loadActiveLooks|canOpenChart|chartAccessFor|canOpenTelegramChat)\(|\brecordsItself\s*:/g;

/** A write of the record of chart access. */
const RECORD = /\b(?:recordChartAccess|recordChartUse)\(/g;

/** Files that use the bare rule without writing the record, each with the reason. */
const NOT_RECORDING: { file: string; why: string }[] = [
  { file: "lib/patient/chartAccess.ts", why: "the chart rule itself, with no database; the checks below call it" },
  {
    file: "lib/patient/chartAccessDb.ts",
    why: "where the checks live; its route check denyUnlessChartAccess records, the bare ones serve the others",
  },
  {
    file: "lib/storage/mediaAccess.ts",
    why: "the file rule with no database; canViewMediaInDb runs it for the routes and records chart files",
  },
  {
    file: "lib/telegram-thread-access.ts",
    why: "a patient's Telegram conversation follows the conversation rule and is not a part of the chart",
  },
  {
    file: "lib/accessSnapshot.ts",
    why: "the text of an access snapshot for a script that compares databases; reads no chart",
  },
  {
    file: "lib/patient/createExisting.ts",
    why: "a create whose id is taken writes nothing; the creator's own retry gets back only what it sent",
  },
  {
    file: "app/api/patient/care-team/route.ts",
    why: "POST joins or leaves a care team, open to every staff member; it only checks the patient exists",
  },
  {
    file: "lib/testAccounts/http.ts",
    why: "tells the command-line tool whether a test account it made could open a patient; opens no chart",
  },
  {
    file: "app/api/medgemma/triage-specialty/route.ts",
    why: "GET gives the Specialty cell MedGemma's line for the rows of a dashboard page, only for charts the reader may open: names from the organization's list and a reason of 12 words, no chart opened. POST (Suggest now) reads the chart and records it (denyUnlessChartAccess)",
  },
  {
    file: "lib/anesthesia/requests.ts",
    why: "says whether a line of the requests queue may offer the way to a chart its reader can already open; opens no chart and sends nothing of one (its own check of a request's reader is mayOpen, which records)",
  },
];

/** The source without comments: a check that is only described checks nothing. */
function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
}

function count(source: string, re: RegExp): number {
  return source.match(re)?.length ?? 0;
}

/** Why a server file does not keep the record by itself, or null. */
export function recordingProblem(source: string): string | null {
  const text = code(source);
  const bare = count(text, BARE);
  if (bare === 0) return null;
  const records = count(text, RECORD);
  return records >= bare ? null : `${bare} use(s) of the chart rule that record nothing, ${records} record write(s)`;
}

const serverFiles = () =>
  [
    ...new Glob("app/**/*.{ts,tsx,js,jsx}").scanSync({ cwd: webRoot }),
    ...new Glob("lib/**/*.{ts,tsx}").scanSync({ cwd: webRoot }),
  ]
    .filter((f) => !/\.test\.(ts|tsx)$/.test(f) && !f.includes("node_modules"))
    .sort();

test("every file that applies the chart rule writes the record of chart access, or says why not", () => {
  const files = serverFiles();
  expect(files.filter((f) => f.startsWith("app/api/") && /\/route\.(ts|js)$/.test(f)).length).toBeGreaterThan(300);
  const listed = new Map(NOT_RECORDING.map((entry) => [entry.file, entry]));
  const problems: string[] = [];
  for (const file of files) {
    const problem = recordingProblem(readFileSync(join(webRoot, file), "utf8"));
    if (problem && !listed.has(file)) {
      problems.push(
        `${file}: ${problem}. Use a recording check (${RECORDING_CHECKS.map((c) => c.name).join(", ")}), ` +
          "write the record (recordChartUse), or list the file here with its reason.",
      );
    }
    if (!problem && listed.has(file)) problems.push(`${file}: keeps the record now. Remove its entry.`);
  }
  expect(problems).toEqual([]);
});

test("the list names real files, once each, each with a one-line reason", () => {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const entry of NOT_RECORDING) {
    if (seen.has(entry.file)) problems.push(`${entry.file}: listed twice`);
    seen.add(entry.file);
    if (!existsSync(join(webRoot, entry.file))) problems.push(`${entry.file}: no such file. Remove its entry.`);
    if (entry.why.trim().length < 20 || entry.why.includes("\n")) problems.push(`${entry.file}: give the reason in one line`);
  }
  expect(problems).toEqual([]);
});

/** The body of `export async function name(` up to the next top-level export. */
function definition(source: string, name: string): string | null {
  const start = source.search(new RegExp(`export\\s+(?:async\\s+)?function\\s+${name}\\(`));
  if (start < 0) return null;
  const rest = source.slice(start + 1);
  const next = rest.search(/\nexport\s/);
  return next < 0 ? rest : rest.slice(0, next);
}

test("each recording check applies the rule and writes the record itself", () => {
  for (const check of RECORDING_CHECKS) {
    const body = definition(code(readFileSync(join(webRoot, check.definedIn), "utf8")), check.name);
    expect(`${check.name}: ${body !== null}`).toBe(`${check.name}: true`);
    expect(`${check.name} records: ${count(body ?? "", /\brecordChartUse\(/g) > 0}`).toBe(`${check.name} records: true`);
    // It takes the request, so the record knows a read from a change and the web from the phone.
    expect(`${check.name} takes the request: ${/\brequest:\s*Request\b/.test(body ?? "")}`).toBe(
      `${check.name} takes the request: true`,
    );
  }
});

test("the rule tells the cases apart", () => {
  const get = "export async function GET(request: NextRequest) {";
  expect(recordingProblem(`${get} const denied = await denyUnlessChartAccess(session, id, request); }`)).toBeNull();
  expect(recordingProblem(`${get} const access = await checkPatientAccess(request, id); }`)).toBeNull();
  expect(recordingProblem(`${get} const check = await checkChartAccess(session, id); }`)).not.toBeNull();
  expect(
    recordingProblem(`${get} const check = await checkChartAccess(session, id); await recordChartUse(u, id, request); }`),
  ).toBeNull();
  // A route that records itself must write the record.
  expect(recordingProblem(`${get} await checkPatientAccess(request, id, { recordsItself: "export" }); }`)).not.toBeNull();
  expect(
    recordingProblem(
      `${get} await checkPatientAccess(request, id, { recordsItself: "export" }); await recordChartAccess(e); }`,
    ),
  ).toBeNull();
  // One write does not cover two bare uses.
  expect(
    recordingProblem(`${get} await checkWithJoinPrompt(s, id); await checkChartAccess(s, id); await recordChartAccess(e); }`),
  ).not.toBeNull();
  // An import or a comment is not a use.
  expect(recordingProblem(`import { checkChartAccess } from "x"; ${get} }`)).toBeNull();
  expect(recordingProblem(`${get} // checkChartAccess(session, id)\n }`)).toBeNull();
});
