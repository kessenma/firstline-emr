// apps/web/lib/demo/demoOnlyRoutes.test.ts
//
// The demo's own routes (app/api/demo) exist on a demo and nowhere else: each
// answers 404 on any other server before it looks at anything
// (docs/features/demo-mode-contract.md). A new route there must be listed in
// DEMO_ONLY_ROUTES (lib/demo/policy.ts) and start with that check.
//
// Source-level on purpose, like app/api/telegram-thread/callerChecks.test.ts.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";
import { DEMO_ONLY_ROUTES, demoDecision, demoRuleFor } from "./policy";
import { countsAsDemoWrite } from "./resetPlan";

const webRoot = join(import.meta.dir, "..", "..");

const files = [...new Glob("app/api/demo/**/route.ts").scanSync({ cwd: webRoot })].sort();
const routeOf = (file: string) => "/" + file.replace(/^app\//, "").replace(/\/route\.ts$/, "");
const sourceOf = (route: string) =>
  readFileSync(join(webRoot, `app${route}/route.ts`), "utf8");

/** The first statement of each exported handler. */
export function firstStatements(source: string): string[] {
  const handlers = [
    ...source.matchAll(/export async function (?:GET|HEAD|POST|PUT|PATCH|DELETE)\([^)]*\)\s*\{\s*\n\s*([^\n]+)/g),
  ];
  return handlers.map((m) => m[1].trim());
}

const NOT_A_DEMO = /^if \(!\(await isDemo\(\)\)\) notFound\(\);$|^if \(!demoEnvOn\(\)\) notFound\(\);$/;

describe("the demo's own routes", () => {
  test("every route under /api/demo is listed, and every listed route exists", () => {
    expect(files.map(routeOf)).toEqual([...DEMO_ONLY_ROUTES].sort());
    expect(files.length).toBeGreaterThanOrEqual(3);
  });

  test("each handler answers 404 off a demo before anything else", () => {
    for (const route of DEMO_ONLY_ROUTES) {
      const first = firstStatements(sourceOf(route));
      expect(`${route}: ${first.length > 0}`).toBe(`${route}: true`);
      for (const statement of first) {
        expect(`${route}: ${NOT_A_DEMO.test(statement)}`).toBe(`${route}: true`);
      }
    }
  });

  test("the rule tells the cases apart", () => {
    const guarded =
      "export async function POST(request: NextRequest) {\n  if (!(await isDemo())) notFound();\n  work();\n}";
    const late =
      "export async function POST(request: NextRequest) {\n  const session = await read(request);\n  if (!(await isDemo())) notFound();\n}";
    expect(firstStatements(guarded).every((s) => NOT_A_DEMO.test(s))).toBe(true);
    expect(firstStatements(late).every((s) => NOT_A_DEMO.test(s))).toBe(false);
    expect(firstStatements(guarded.replace("await isDemo()", "await isAdmin()"))[0]).not.toMatch(
      NOT_A_DEMO,
    );
  });
});

describe("POST /api/demo/intake", () => {
  const source = sourceOf("/api/demo/intake");

  test("a demo lets it through, and the rule says why", () => {
    expect(demoDecision("POST", "/api/demo/intake")).toBe("allow");
    expect(demoRuleFor("/api/demo/intake")?.write).toBe("allow");
    // It answers POST only.
    expect(/export async function (GET|PUT|PATCH|DELETE)\b/.test(source)).toBe(false);
  });

  test("order: a demo, a signed-in session, then the work", () => {
    const at = (needle: string) => source.indexOf(needle, source.indexOf("export async function POST"));
    const demo = at("if (!(await isDemo())) notFound();");
    const session = at("await verifySessionFromRequest(request)");
    const refused = at("status: 401");
    const work = at("await startDemoIntake(");
    expect(demo).toBeGreaterThan(0);
    expect(session).toBeGreaterThan(demo);
    expect(refused).toBeGreaterThan(session);
    expect(work).toBeGreaterThan(refused);
  });

  test("it marks the write itself, after the patient is made", () => {
    // The proxy leaves the demo's own routes out (entering must not count as a change).
    expect(countsAsDemoWrite("POST", "/api/demo/intake")).toBe(false);
    const made = source.indexOf("await startDemoIntake(");
    const marked = source.indexOf("noteDemoWrite();");
    expect(marked).toBeGreaterThan(made);
    // Not for a refused request: the mark comes after the refusals.
    expect(marked).toBeGreaterThan(source.indexOf("status: started.status"));
  });

  test("the work uses the product's own helpers, and nothing that sends", () => {
    const lib = readFileSync(join(webRoot, "lib/demo/intake.ts"), "utf8");
    for (const helper of [
      "createPatient",
      "createTelegramThread",
      "generateIntakeToken",
      "deleteTelegramThread",
    ]) {
      expect(`${helper}: ${lib.includes(`${helper}(`)}`).toBe(`${helper}: true`);
    }
    expect(lib).toContain('from "@/lib/telegram-db-helpers"');
    for (const text of [lib, source, readFileSync(join(webRoot, "lib/demo/intakeRules.ts"), "utf8")]) {
      // Named in a comment is fine; imported or called is not.
      expect(
        /from "[^"]*telegram-send"|callTelegramBotApi\(|node-telegram-bot-api|sendPatient\w*\(/.test(
          text,
        ),
      ).toBe(false);
    }
  });

  test("the answer is the shared type's shape", () => {
    for (const key of ["success: true", "formPath:", "formUrl:", "patientId:"]) {
      expect(source).toContain(key);
    }
    const shared = readFileSync(
      join(webRoot, "..", "..", "packages/shared/src/demo/types.ts"),
      "utf8",
    );
    expect(shared).toContain("export interface DemoIntakeStart");
  });
});
