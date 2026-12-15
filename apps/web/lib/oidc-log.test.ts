import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { describeErrorForLog } from "./oidc-log";

describe("describeErrorForLog", () => {
  test("keeps the error kind, code and message", () => {
    const error = Object.assign(new Error("relation does not exist"), { code: "42P01" });
    expect(describeErrorForLog(error)).toBe("Error 42P01: relation does not exist");
  });

  test("drops query parameters and email addresses", () => {
    const error = new Error(
      'Failed query: select "id" from "users" where "email" = $1\nparams: zz.demo@example.org,Zara',
    );
    const line = describeErrorForLog(error);
    expect(line).toContain('Failed query: select "id" from "users"');
    expect(line).not.toContain("zz.demo@example.org");
    expect(line).not.toContain("Zara");
    expect(describeErrorForLog(new Error("no admin row for zz.demo@example.org"))).toBe(
      "Error: no admin row for [email]",
    );
  });

  test("includes a wrapped cause's message, also cleaned", () => {
    const error = new Error("Failed query: insert ...\nparams: x@example.org", {
      cause: new Error('duplicate key value violates unique constraint "users_email_unique"'),
    });
    expect(describeErrorForLog(error)).toBe(
      'Error: Failed query: insert ... | cause: duplicate key value violates unique constraint "users_email_unique"',
    );
  });

  test("non-errors", () => {
    expect(describeErrorForLog("contact a@example.org")).toBe("contact [email]");
    expect(describeErrorForLog({ email: "a@example.org" })).toBe("non-error value thrown");
  });
});

describe("OIDC routes answer 500 with a fixed message", () => {
  const api = join(import.meta.dir, "..", "app", "api", "oidc");
  for (const file of ["[...oidc]/route.ts", "interaction/route.ts"]) {
    test(file, () => {
      const source = readFileSync(join(api, file), "utf8");
      expect(source).not.toMatch(/error\.message\s*\|\|/);
      expect(source).not.toMatch(/console\.error\([^)]*,\s*(error|tokenError)\)/);
    });
  }
});

describe("OIDC log lines name no account", () => {
  const web = join(import.meta.dir, "..");
  const files = [
    "lib/oidc-provider.ts",
    "lib/oidc-adapter.ts",
    "app/api/oidc/[...oidc]/route.ts",
    "app/api/oidc/interaction/route.ts",
  ];
  for (const file of files) {
    test(file, () => {
      const source = readFileSync(join(web, file), "utf8");
      const logCalls = source.match(/console\.(log|info|warn|error)\([^;]*/g) ?? [];
      for (const call of logCalls) {
        expect(call).not.toMatch(/\$\{[^}]*(email|user\b|user\.|\bid\b|accountId|userId)/i);
        expect(call).not.toMatch(/,\s*(email|user|id|accountId|userId)\b/);
      }
    });
  }
});
