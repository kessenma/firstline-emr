// apps/web/lib/demo/switchCheck.test.ts
//
// DEMO_MODE set on a server that is not a demo: the admin is told, and a
// server without the setting sees nothing new.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { demoSwitchCheck } from "./switchCheck";

describe("DEMO_MODE on a server that is not a demo", () => {
  test("no setting: no line at all", () => {
    expect(demoSwitchCheck(false, false)).toBeNull();
    // Can't happen (isDemo needs the setting), and still shows nothing.
    expect(demoSwitchCheck(false, true)).toBeNull();
  });

  test("a real demo: no line", () => {
    expect(demoSwitchCheck(true, true)).toBeNull();
  });

  test("the setting without the marker: a failed check that says what to do", () => {
    const check = demoSwitchCheck(true, false);
    expect(check?.id).toBe("demo");
    expect(check?.ok).toBe(false);
    expect(check?.detail).toContain("DEMO_MODE");
    expect(check?.detail).toContain("remove it");
  });

  test("the server checks add the line only through this rule", () => {
    const source = readFileSync(
      join(import.meta.dir, "..", "server-config", "checks.ts"),
      "utf8",
    );
    expect(source).toContain("demoSwitchCheck(true, await isDemo())");
    // Asked only when the setting is on: no database call for it otherwise.
    expect(source).toContain("if (!demoEnvOn()) return checks;");
  });
});
