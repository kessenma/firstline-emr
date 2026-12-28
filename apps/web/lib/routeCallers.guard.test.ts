// Every API route checks its caller or is listed with a reason.
//
// proxy.ts passes every /api request on to its handler, so each handler checks who is
// calling. For every route file under app/api:
//
// - one that asks for a staff session (lib/dal.ts, or a helper that wraps it) or for the
//   service key, at least once per handler, passes;
// - anything else must be listed in routeCallers.allow.ts with its kind and the reason.
//
// The list is held to the files too: an entry for a file that is gone, that passes by
// itself, or that no longer holds the check the entry names fails. Source-level on purpose:
// replacing "@/lib/dal" for a walk over every route would last for the whole test run.
import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";
import { OPEN_ROUTES, type OpenRouteKind } from "./routeCallers.allow";

const webRoot = join(import.meta.dir, "..");

const HANDLER =
  /export\s+(?:async\s+)?function\s+(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b|export\s+const\s+(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b|\bas\s+(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/g;

// The staff session, through lib/dal.ts.
const DAL = /\b(?:verifySessionFromRequest|verifySession|requireAdmin|requireAccountType)\(/g;

// Helpers that take the request and ask lib/dal.ts themselves. Each names the files that
// define it and what each must hold (a call into lib/dal.ts, or another helper here).
const WRAPPERS: { call: RegExp; definedIn: [file: string, through: string][] }[] = [
  { call: /\bwithAdmin\(/g, definedIn: [["lib/fhir/jobs/http.ts", "verifySessionFromRequest("]] },
  {
    call: /\bguard\(\s*(?:request|req)\b/g,
    definedIn: [["app/api/admin/data-exchange/connection/_lib/service.ts", "verifySessionFromRequest("]],
  },
  {
    call: /\bhandlers\.\w+\(\s*(?:request|req)\b/g,
    definedIn: [
      ["app/api/admin/data-exchange/api-clients/_lib/handlers.ts", "withAdmin("],
      ["app/api/admin/data-exchange/auto-send/_lib/handlers.ts", "withAdmin("],
    ],
  },
  { call: /\bpatientNamesRoute\(/g, definedIn: [["lib/fhir/send/names.ts", "withAdmin("]] },
  {
    call: /\b(?:readGate|featureGate|writeGate|listWriteGate)\(/g,
    definedIn: [["lib/anesthesia/http.ts", "verifySessionFromRequest("]],
  },
  { call: /\bcheckPatientAccess\(/g, definedIn: [["lib/clinical/access.ts", "verifySessionFromRequest("]] },
  { call: /\bwithMyCasesSession\(/g, definedIn: [["lib/my-cases/http.ts", "verifySessionFromRequest("]] },
];

// The organization's own services, presenting the service key.
const SERVICE_KEY = /\b(?:validateApiKey|serviceKeyMatches)\(|constantTimeEqual\([^)]*FIRSTLINE_SERVICE_KEY/g;

/** Kinds whose entry must name the check the file holds. */
const KINDS_THAT_HOLD: readonly OpenRouteKind[] = ["own-gate", "other-session", "shared-check"];

/** The source without comments: a check that is only described checks nothing. */
function code(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
}

function count(source: string, re: RegExp): number {
  return source.match(re)?.length ?? 0;
}

/** Why a route file does not pass by itself, or null. */
export function callerCheckProblem(source: string): string | null {
  const text = code(source);
  const handlers = count(text, HANDLER);
  if (handlers === 0) return "no handler found";
  const checks =
    count(text, DAL) + count(text, SERVICE_KEY) + WRAPPERS.reduce((n, wrapper) => n + count(text, wrapper.call), 0);
  return checks >= handlers ? null : `${handlers} handler(s), ${checks} caller check(s)`;
}

const routeFiles = () =>
  [...new Glob("app/api/**/route.{ts,js,tsx,jsx}").scanSync({ cwd: webRoot })].sort();

test("every API route checks its caller or is listed with a reason", () => {
  const files = routeFiles();
  expect(files.length).toBeGreaterThan(300);
  const listed = new Map(OPEN_ROUTES.map((entry) => [entry.file, entry]));
  const problems: string[] = [];
  for (const file of files) {
    const problem = callerCheckProblem(readFileSync(join(webRoot, file), "utf8"));
    if (problem && !listed.has(file)) {
      problems.push(`${file}: ${problem}. Add the check, or list the route in lib/routeCallers.allow.ts with its reason.`);
    }
    if (!problem && listed.has(file)) {
      problems.push(`${file}: checks its caller now. Remove its entry from lib/routeCallers.allow.ts.`);
    }
  }
  expect(problems).toEqual([]);
});

test("the list names real files, once each, each with what it says it holds", () => {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const entry of OPEN_ROUTES) {
    if (seen.has(entry.file)) problems.push(`${entry.file}: listed twice`);
    seen.add(entry.file);
    if (!/^app\/api\/.+\/route\.(ts|js|tsx|jsx)$/.test(entry.file)) problems.push(`${entry.file}: not a route file`);
    if (!existsSync(join(webRoot, entry.file))) {
      problems.push(`${entry.file}: no such file. Remove its entry.`);
      continue;
    }
    if (entry.why.trim().length < 20 || entry.why.includes("\n")) problems.push(`${entry.file}: give the reason in one line`);
    if (entry.kind === "undecided" && !entry.why.startsWith("undecided, see lead")) {
      problems.push(`${entry.file}: an undecided route says "undecided, see lead"`);
    }
    const holds = KINDS_THAT_HOLD.includes(entry.kind);
    if (holds && !entry.holds) problems.push(`${entry.file}: a ${entry.kind} entry names the check the file holds`);
    if (!holds && entry.holds) problems.push(`${entry.file}: a ${entry.kind} entry holds nothing; drop "holds"`);
    if (entry.holds && !code(readFileSync(join(webRoot, entry.file), "utf8")).includes(entry.holds)) {
      problems.push(`${entry.file}: no longer holds ${entry.holds}`);
    }
  }
  expect(problems).toEqual([]);
});

test("each helper that counts as a check asks for the session itself", () => {
  for (const wrapper of WRAPPERS) {
    for (const [file, through] of wrapper.definedIn) {
      const source = code(readFileSync(join(webRoot, file), "utf8"));
      expect(`${file}: ${source.includes(through)}`).toBe(`${file}: true`);
    }
  }
});

test("the rule tells the cases apart", () => {
  const get = "export async function GET(request: NextRequest) {";
  const post = "export async function POST(request: NextRequest) {";
  const read = "const session = await verifySessionFromRequest(request); if (!session) return a;";
  expect(callerCheckProblem(`${get} return b; }`)).not.toBeNull();
  expect(callerCheckProblem(`${get} ${read} return b; }`)).toBeNull();
  expect(callerCheckProblem(`${get} const gate = await writeGate(request); return b; }`)).toBeNull();
  expect(callerCheckProblem(`${get} return withAdmin(request, work); }`)).toBeNull();
  expect(callerCheckProblem(`${get} if (!validateApiKey(request.headers.get("authorization"))) return a; }`)).toBeNull();
  expect(
    callerCheckProblem(`${get} if (!constantTimeEqual(token, process.env.FIRSTLINE_SERVICE_KEY)) return a; }`),
  ).toBeNull();
  // An import, a comment or another function's name is not a check.
  expect(callerCheckProblem(`import { verifySessionFromRequest } from "@/lib/dal"; ${get} return b; }`)).not.toBeNull();
  expect(callerCheckProblem(`${get} // verifySessionFromRequest(request)\n return b; }`)).not.toBeNull();
  expect(callerCheckProblem(`${get} /* verifySessionFromRequest(request) */ return b; }`)).not.toBeNull();
  expect(callerCheckProblem(`${get} const x = await safeguard(request); return b; }`)).not.toBeNull();
  // Two handlers need two checks; so do handlers exported another way.
  expect(callerCheckProblem(`${get} ${read} return b; } ${post} return c; }`)).not.toBeNull();
  expect(callerCheckProblem(`${get} ${read} return b; } ${post} ${read} return c; }`)).toBeNull();
  expect(callerCheckProblem(`const handle = () => b; export const GET = handle; export const POST = handle;`)).not.toBeNull();
  expect(callerCheckProblem(`export { auth as GET, auth as POST }`)).not.toBeNull();
  expect(callerCheckProblem(`const helper = 1;`)).toBe("no handler found");
});
