// Every public route prefix in proxy.ts has a reason to be public. Retired
// addresses stay out of the list so the prefix can't open something new later.
import { describe, expect, test } from "bun:test";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

const webRoot = join(import.meta.dir, "..");
const proxySource = readFileSync(join(webRoot, "proxy.ts"), "utf8");

describe("proxy public routes", () => {
  test.each(["/api/mobile-auth", "/api/test-mobile-auth"])(
    "%s is not public and has no route",
    (prefix) => {
      expect(proxySource).not.toContain(`"${prefix}"`);
      expect(existsSync(join(webRoot, "app", prefix))).toBe(false);
    },
  );

  test("phone sign-in stays reachable under /api/auth", () => {
    expect(proxySource).toContain(`"/api/auth"`);
    expect(existsSync(join(webRoot, "app/api/auth/mobile-login/route.ts"))).toBe(true);
  });
});
