// lib/anesthesia/drugReports.guard.test.ts
// The page for local staff (docs/features/anesthesia/drugs-on-a-mission, phase DR5): what the
// code of the feature must keep true, read from the code itself. No database.
//
//   - a link's id and its code come from the secure source; the tables keep digests and have no
//     column that could hold either; nothing logs an id, a code or a request's address;
//   - the two routes outside sign-in answer only through the few answers of drugReportHttp.ts,
//     and the one answer is one status and one body;
//   - a report reaches the sheet only through the sheet's own save; nothing in the feature's
//     files adds, compares or sorts a number (the sheet's arithmetic guard reads them here);
//   - no secret, key or long random-looking text is written in a file of the feature, tests
//     included;
//   - neither table is in a sync rule; both are emptied by the demo's reset;
//   - the demo's rules and the list of pages outside sign-in name the feature's addresses.
//
// Importing the sheet's arithmetic guard for its reader runs its own tests once more in this
// file: the count of tests rises by those, and they are the same tests.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { getTableColumns } from "drizzle-orm";
import { NextRequest } from "next/server";
import { missionDrugReportAttempts, missionDrugReports } from "@/db/schema/missionDrugReports";
import { demoDecision, demoRuleFor } from "@/lib/demo/policy";
import { KEEP_TABLES, WIPE_TABLES, countsAsDemoWrite } from "@/lib/demo/resetPlan";
import { RX_ACCESS_POLICY } from "@/lib/rx-access-policy";
import { proxy } from "@/proxy";
import { reportRefused, reportRejected, reportWait } from "./drugReportHttp";
import { DRUG_REPORT_API_PREFIX, DRUG_REPORT_LIMITS, DRUG_REPORT_PAGE_PREFIX, DRUG_REPORTS_PATH } from "./drugReportSend";
import { findArithmetic } from "./drugSheetNumbers.guard.test";

process.env.NEXTAUTH_SECRET ??= "proxy-test-secret-not-real";

const WEB = join(import.meta.dir, "../..");
const REPO = join(WEB, "../..");
const read = (file: string) => readFileSync(join(WEB, file), "utf8");
/** Code with its comments taken out, so a comment can say what the code must not do. */
const code = (file: string) =>
  read(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\s\/\/ .*$/gm, "");

const LIB = "lib/anesthesia/drugReports.ts";
const HTTP = "lib/anesthesia/drugReportHttp.ts";
const OUTSIDE_ROUTES = ["app/api/mission-drug-report/[id]/route.ts", "app/api/mission-drug-report/[id]/unlock/route.ts"];
const KEEPER_ROUTE = "app/api/anesthesia/drug-reports/route.ts";

/** Every file of the feature that is not a test. */
const FILES = [
  "db/schema/missionDrugReports.ts",
  LIB,
  HTTP,
  "lib/anesthesia/drugReportProof.ts",
  "lib/anesthesia/drugReportSend.ts",
  ...OUTSIDE_ROUTES,
  KEEPER_ROUTE,
  "app/mission-drugs/[id]/page.tsx",
  "components/anesthesia-drugs/LocalReportView.tsx",
  "components/anesthesia-drugs/DrugReportsPanel.tsx",
  "components/anesthesia-drugs/drugReportsApi.ts",
];
const TESTS = ["lib/anesthesia/drugReports.guard.test.ts", "lib/anesthesia/drugReports.db.test.ts", "lib/anesthesia/drugReportsReset.db.test.ts", "lib/anesthesia/drugReportSend.test.ts", "lib/anesthesia/drugReportProof.test.ts"];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("a link's id and its code", () => {
  test("both come from the secure source, and the id is long enough that it cannot be guessed", () => {
    const lib = code(LIB);
    expect(lib).toContain("randomHex(DRUG_REPORT_LIMITS.linkIdBytes)");
    expect(lib).toContain("generateAccessCode()");
    expect(lib).toContain("generateCodeSalt()");
    expect(lib).not.toMatch(/Math\.random|randomUUID|Date\.now\(\)\.toString/);
    // 32 random bytes: 256 bits, against a six-digit code's throttle of a handful of tries an hour.
    expect(DRUG_REPORT_LIMITS.linkIdBytes).toBeGreaterThanOrEqual(32);
    expect(RX_ACCESS_POLICY.CODE_DIGITS).toBe(6);
  });

  test("the tables keep digests: no column could hold a link's id or a code", () => {
    const report = Object.values(getTableColumns(missionDrugReports)).map((c) => c.name);
    expect(report).toContain("link_hash");
    expect(report).toContain("code_hash");
    expect(report).toContain("code_salt");
    expect(report.filter((name) => /^(code|link|link_id|url|token|secret)$/.test(name))).toEqual([]);
    // The record of use: what happened, when, and the address as a keyed digest. Nothing else.
    expect(Object.values(getTableColumns(missionDrugReportAttempts)).map((c) => c.name).sort()).toEqual(["at", "earlier", "id", "ip_hash", "report_id", "what"]);
    // What is stored of the id is its digest, and of the code a salted digest, as the prescription pages store theirs.
    const lib = code(LIB);
    expect(lib).toContain("linkHash: linkHashOf(linkId)");
    expect(lib).toContain("codeHash: hashAccessCode(code, codeSalt)");
    // The id and the code are written nowhere else: not into the record of use, not into a row.
    expect(lib).not.toMatch(/\n\s+(linkId|code)(: [a-zA-Z]+)?,\n/);
    expect(lib).toContain("await handle.insert(missionDrugReportAttempts).values({ reportId, what, ipHash, earlier })");
    expect(lib).toMatch(/const ipHash = hashIp\(input\.ip\)/);
  });

  test("nothing logs an id, a code or a request's address", () => {
    for (const file of [LIB, "lib/anesthesia/drugReportProof.ts", "lib/anesthesia/drugReportSend.ts", ...OUTSIDE_ROUTES]) {
      expect({ file, logs: /console\.|logger\./.test(code(file)) }).toEqual({ file, logs: false });
    }
    // The one log line of the outside routes: the kind of error, never its text and never the request.
    const logs = code(HTTP).match(/console\.[a-z]+\([^;]*;/g) ?? [];
    expect(logs).toEqual(["console.error(`[mission-drug-report][${label}] failed:`, errorSummary(error));"]);
    for (const file of [...OUTSIDE_ROUTES, HTTP]) {
      expect({ file, reads: /request\.url|nextUrl|\.href|searchParams|referer/i.test(code(file)) }).toEqual({ file, reads: false });
    }
    // An error never carries what was sent: the answers are fixed words.
    expect(code(HTTP)).not.toMatch(/error:\s*(String\(|`|error\.|e\.)/);
  });
});

describe("the answers outside sign-in", () => {
  test("the one answer is one status and one body, every time", async () => {
    const a = reportRejected();
    const b = reportRejected();
    expect(a.status).toBe(401);
    expect(await a.text()).toBe(await b.text());
    expect(JSON.parse(await reportRejected().text())).toEqual({ error: "rejected" });
    expect([...reportRejected().headers.keys()].sort()).toEqual([...reportRejected().headers.keys()].sort());
    expect(reportRejected().headers.get("set-cookie")).toBeNull();
    // "Wait" is the one thing that says more, and a refused send says nothing about what was wrong.
    expect(reportWait(1000).status).toBe(429);
    expect(JSON.parse(await reportWait(null).text())).toEqual({ error: "throttled" });
    expect(JSON.parse(await reportRefused().text())).toEqual({ error: "refused" });
  });

  test("the two routes answer only through those answers", () => {
    for (const file of OUTSIDE_ROUTES) {
      const text = code(file);
      expect({ file, own: /NextResponse|new Response|Response\.json|status:/.test(text) }).toEqual({ file, own: false });
      // Every way out of a handler is one of the answers of drugReportHttp.ts.
      const returns = [...text.matchAll(/return ([^;]+);/g)].map((m) => m[1]);
      expect(returns.length).toBeGreaterThan(0);
      for (const r of returns) expect({ file, r, known: /^(reportAnswer|reportFailure|reportRejected|withReportProof|.* \? report(Wait|Refused|Answer)\([^)]*\) : reportRejected\(\))/.test(r) }).toEqual({ file, r, known: true });
    }
    // The check answers "rejected" for a link that is not there, a wrong code, an ended or locked
    // link and the record switched off alike; only a running throttle answers "wait".
    const lib = code(LIB);
    expect(lib).toContain('if (!on || state !== "open") {');
    expect(lib).toContain('return decision.reason === "throttled" ? { ok: false, reason: "wait", retryAfterMs: decision.retryAfterMs } : REJECTED;');
  });
});

describe("a report and the sheet", () => {
  test("the sheet's rows are written by the sheet's own file and no other", () => {
    const writers = sources(WEB)
      .filter((path) => /\.(insert|update|delete)\(\s*missionDrugSheetRows\s*\)/.test(readFileSync(path, "utf8")))
      .map((path) => relative(WEB, path));
    expect(writers).toEqual(["lib/anesthesia/drugSheet.ts"]);
    const lib = code(LIB);
    // A taken line goes through the sheet's own reader of a save and the sheet's own save.
    expect(lib).toContain("validateDrugSheetSave(made.body)");
    expect(lib).toContain("saveDrugSheetRowIn(tx, access.scope.missionId, input, session, byName, now,");
    expect(lib).not.toMatch(/mission_drug_sheet_rows|missionDrugSheetChanges/);
    // A send writes the link's own row and the record of use: the only two tables this file writes.
    const written = [...lib.matchAll(/\.(insert|update|delete)\(\s*(mission[A-Za-z]+)\s*\)/g)].map((m) => m[2]);
    expect([...new Set(written)].sort()).toEqual(["missionDrugReportAttempts", "missionDrugReports"]);
  });

  test("every signed-in function asks the sheet's one rule, and its move keep", () => {
    const lib = code(LIB);
    const asks = lib.match(/await keeperAccess\((db|tx), missionId, session\)/g) ?? [];
    // read, earlier sends, make, take, set aside or end.
    expect(asks.length).toBe(5);
    expect(lib).toContain("const access = await sheetAccess(handle, missionId, session);");
    expect(lib).toContain('if (!access.may.includes("keep")) return { ok: false, why: "not_allowed" };');
    // The route hands every request to those functions behind the record's own gate.
    const route = code(KEEPER_ROUTE);
    expect((route.match(/await featureGate\(request\)/g) ?? []).length).toBe(2);
    expect(route).not.toMatch(/isAdmin|accountType|markers|isCurrentMember/);
  });

  test("nothing in the feature's files adds, compares or sorts a number", () => {
    for (const file of FILES) expect(findArithmetic(`apps/web/${file}`, read(file), [])).toEqual([]);
  });
});

describe("no secret in the repository", () => {
  test("no file of the feature, tests included, holds a long random-looking text", () => {
    for (const file of [...FILES, ...TESTS]) {
      const text = read(file);
      const hex = text.match(/\b[0-9a-f]{32,}\b/gi) ?? [];
      // 40 or more letters, digits and token signs in a row, with digits among them: a key, a token, a digest.
      const tokens = (text.match(/[A-Za-z0-9+=_-]{40,}/g) ?? []).filter((run) => (run.match(/[0-9]/g) ?? []).length >= 5);
      expect({ file, hex, tokens }).toEqual({ file, hex: [], tokens: [] });
    }
  });
});

describe("the two tables stay on the server and leave with a demo's reset", () => {
  test("neither is in a sync rule", () => {
    const rules = readFileSync(join(REPO, "apps/powersync-server/config/sync-rules.yaml"), "utf8").replace(/#.*$/gm, "");
    expect(rules.length).toBeGreaterThan(1000);
    expect(rules).not.toMatch(/mission_drug_report/);
    // Nor does the phone declare them.
    for (const path of sources(join(REPO, "apps/mobile/src"))) expect({ path: relative(REPO, path), names: /mission_drug_report/.test(readFileSync(path, "utf8")) }).toEqual({ path: relative(REPO, path), names: false });
  });

  test("both are in the reset's list of tables it empties", () => {
    for (const table of ["mission_drug_reports", "mission_drug_report_attempts"]) {
      expect(WIPE_TABLES as readonly string[]).toContain(table);
      expect(KEEP_TABLES as readonly string[]).not.toContain(table);
    }
  });
});

describe("the demo and the pages outside sign-in", () => {
  const id = "a".repeat(8);

  test("the demo's rules name all three routes: a visitor's links are made and used in their own copy", () => {
    const outside = `${DRUG_REPORT_API_PREFIX}${id}`;
    expect(demoRuleFor(DRUG_REPORTS_PATH)?.route).toBe(DRUG_REPORTS_PATH);
    expect(demoRuleFor(outside)?.route).toBe("/api/mission-drug-report/[id]");
    expect(demoRuleFor(`${outside}/unlock`)?.route).toBe("/api/mission-drug-report/[id]/unlock");
    for (const [method, path] of [["GET", DRUG_REPORTS_PATH], ["POST", DRUG_REPORTS_PATH], ["GET", outside], ["POST", outside], ["POST", `${outside}/unlock`]] as const) {
      expect({ method, path, decision: demoDecision(method, path) }).toEqual({ method, path, decision: "allow" });
    }
    // Every write to them gives the next reset something to undo.
    for (const path of [DRUG_REPORTS_PATH, outside, `${outside}/unlock`]) expect(countsAsDemoWrite("POST", path)).toBe(true);
    expect(demoRuleFor(DRUG_REPORTS_PATH)).toMatchObject({ read: "allow", write: "allow" });
    expect(demoRuleFor("/api/mission-drug-report/[id]/unlock")?.write).toBe("allow");
  });

  test("the page and its routes open without a session, and nothing beside them does", async () => {
    const signedOut = async (path: string) => {
      const res = await proxy(new NextRequest(new URL(path, "http://localhost:3000")));
      return { passes: res.headers.get("x-middleware-next") === "1", to: res.headers.get("location") ? new URL(res.headers.get("location")!).pathname : null };
    };
    expect(await signedOut(`${DRUG_REPORT_PAGE_PREFIX}${id}`)).toEqual({ passes: true, to: null });
    expect(await signedOut(`${DRUG_REPORT_API_PREFIX}${id}/unlock`)).toEqual({ passes: true, to: null });
    for (const path of ["/mission-drugs", "/mission-drugsx", `/mission-drugs-other/${id}`, "/anesthesia-drugs/org"]) {
      expect({ path, ...(await signedOut(path)) }).toEqual({ path, passes: false, to: "/auth/login" });
    }
  });
});
