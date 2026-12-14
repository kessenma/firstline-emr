// Sign-in and session checks write no personal details to the server log:
// no email address, admin flag or secret length on a console line.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";

const webRoot = join(import.meta.dir, "..");
const files = [
  "lib/dal.ts",
  "lib/mobileAuth.ts",
  "lib/sessionToken.ts",
  "lib/sessionTokenAccount.ts",
  "app/api/auth/mobile-login/route.ts",
  "app/api/auth/mobile-login/verify-2fa/route.ts",
  "app/api/auth/refresh-powersync/route.ts",
  "app/api/user/check-authorization/route.ts",
  "app/api/user/[id]/route.ts",
];

// A console call and its arguments, up to the closing parenthesis and `;`.
const consoleCalls = (source: string) => source.match(/console\.\w+\([\s\S]*?\);/g) ?? [];

describe("sign-in and session logs", () => {
  test.each(files)("%s logs no email, admin flag or secret", (rel) => {
    const source = readFileSync(join(webRoot, rel), "utf8");
    const offending = consoleCalls(source).filter((call) =>
      /email|isAdmin|SECRET|secret|token\.length|Token preview/.test(call),
    );
    expect(offending).toEqual([]);
  });
});
