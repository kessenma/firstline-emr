// What's new on a demo server (whats-new-in-the-apps.md, 3B; docs/features/demo-mode-plan.md):
// reading the page and storing the lines read work for a visitor, and neither counts as a change
// that forces a reset. The seen set is written into the visitor's own settings row through
// PATCH /api/user-settings/{id}, which the route allows for the caller's own id only.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { demoDecision } from "./policy";
import { countsAsDemoWrite } from "./resetPlan";

const webRoot = join(import.meta.dir, "..", "..");
const ID = "aaaaaaaa-0000-4000-8000-0000000000d1";

/** The source without comments: a check that is only described checks nothing. */
const code = (path: string) =>
  readFileSync(join(webRoot, path), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1");

describe("What's new on a demo", () => {
  test("the dot's route and the settings route run for a visitor", () => {
    expect(demoDecision("GET", "/api/whats-new")).toBe("allow");
    expect(demoDecision("GET", `/api/user-settings/${ID}`)).toBe("allow");
    expect(demoDecision("PATCH", `/api/user-settings/${ID}`)).toBe("allow");
  });

  test("neither reading the dot nor storing the lines read marks the demo as written", () => {
    expect(countsAsDemoWrite("GET", "/api/whats-new")).toBe(false);
    expect(countsAsDemoWrite("PATCH", `/api/user-settings/${ID}`)).toBe(false);
    expect(countsAsDemoWrite("PATCH", `/api/user-settings/${ID}/`)).toBe(false);
  });

  test("only that: other methods, a deeper address and other settings-like routes still count", () => {
    expect(countsAsDemoWrite("POST", `/api/user-settings/${ID}`)).toBe(true);
    expect(countsAsDemoWrite("DELETE", `/api/user-settings/${ID}`)).toBe(true);
    expect(countsAsDemoWrite("PUT", `/api/user-settings/${ID}`)).toBe(true);
    expect(countsAsDemoWrite("PATCH", `/api/user-settings/${ID}/more`)).toBe(true);
    expect(countsAsDemoWrite("PATCH", "/api/user-settings")).toBe(true);
    expect(countsAsDemoWrite("PATCH", `/api/user/${ID}`)).toBe(true);
    expect(countsAsDemoWrite("PATCH", `/api/patient/${ID}`)).toBe(true);
  });

  test("the settings route answers PATCH only, and refuses another person's id before it writes", () => {
    const route = code("app/api/user-settings/[id]/route.ts");
    const handlers = [...route.matchAll(/export\s+async\s+function\s+(\w+)/g)].map((m) => m[1]);
    expect(handlers.sort()).toEqual(["GET", "PATCH"]);
    const patch = route.slice(route.indexOf("export async function PATCH"));
    const refusal = patch.indexOf("session.userId !== userId");
    expect(refusal).toBeGreaterThan(-1);
    for (const write of [".update(", ".insert(", ".delete(", ".execute("]) {
      const at = patch.indexOf(write);
      if (at !== -1) expect(`${write} after the refusal: ${at > refusal}`).toBe(`${write} after the refusal: true`);
    }
  });

  test("the dot's route only reads", () => {
    const route = code("app/api/whats-new/route.ts") + code("lib/whatsNew/server.ts");
    expect(route).toContain("verifySessionFromRequest(");
    expect([...route.matchAll(/export\s+async\s+function\s+(\w+)/g)].map((m) => m[1])).toEqual([
      "GET",
      "whatsNewPageFor",
      "whatsNewDotFor",
    ]);
    for (const write of [".update(", ".insert(", ".delete(", ".execute(", ".transaction("]) {
      expect(`${write}: ${route.includes(write)}`).toBe(`${write}: false`);
    }
  });
});
