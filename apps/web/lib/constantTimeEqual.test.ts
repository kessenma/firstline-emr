import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { constantTimeEqual } from "./constantTimeEqual";

describe("constantTimeEqual", () => {
  test("equal values match", () => {
    expect(constantTimeEqual("demo-key-0001", "demo-key-0001")).toBe(true);
    expect(constantTimeEqual("ключ-ü-🔑", "ключ-ü-🔑")).toBe(true);
  });

  test("different values, prefixes and extensions don't match", () => {
    expect(constantTimeEqual("demo-key-0002", "demo-key-0001")).toBe(false);
    expect(constantTimeEqual("demo-key", "demo-key-0001")).toBe(false);
    expect(constantTimeEqual("demo-key-0001x", "demo-key-0001")).toBe(false);
    expect(constantTimeEqual("", "demo-key-0001")).toBe(false);
    // Same length in characters, different bytes.
    expect(constantTimeEqual("é", "e")).toBe(false);
  });

  test("an unset or empty configured value matches nothing", () => {
    expect(constantTimeEqual("", "")).toBe(false);
    expect(constantTimeEqual("", undefined)).toBe(false);
    expect(constantTimeEqual("undefined", undefined)).toBe(false);
    expect(constantTimeEqual(null, null)).toBe(false);
    expect(constantTimeEqual(undefined, "demo-key-0001")).toBe(false);
  });

  test("uses no Node-only modules, so proxy.ts can import it", () => {
    const source = readFileSync(join(import.meta.dir, "constantTimeEqual.ts"), "utf8");
    expect(source).not.toMatch(/from ["'](node:)?crypto["']/);
    expect(source).not.toMatch(/\bBuffer\b/);
  });
});

describe("secret comparisons use constantTimeEqual", () => {
  const web = join(import.meta.dir, "..");
  const files = [
    "proxy.ts",
    "utils/telegram/validateApiKey.ts",
    "app/api/telegram-thread/[telegramChatId]/save-message/route.ts",
    "app/api/telegram-thread/link-patient/route.ts",
    "app/api/oidc/[...oidc]/route.ts",
  ];
  for (const file of files) {
    test(file, () => {
      const source = readFileSync(join(web, file), "utf8");
      expect(source).toContain("constantTimeEqual(");
      expect(source).not.toMatch(/[!=]==\s*process\.env\.FIRSTLINE_SERVICE_KEY/);
      expect(source).not.toMatch(/[!=]==\s*expectedClientSecret/);
      expect(source).not.toMatch(/[!=]==\s*expectedKey\b/);
    });
  }
});
