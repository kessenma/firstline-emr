// Server code takes an account's rights (admin flag, account type,
// specialties) from the database through lib/dal.ts (verifySession in server
// components, verifySessionFromRequest in routes), never from the NextAuth
// session cookie. Client components may show them (useSession), since every
// answer they lead to is checked on the server.
//
// Source-level on purpose: a session read in another test file stays mocked
// for the whole run.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const webRoot = join(import.meta.dir, "..");

const FROM_COOKIE = [
  // session.user.isAdmin, session?.user?.accountType, ...
  /\.user\??\.(isAdmin|accountType|doctorSpecialty)\b/g,
  // getToken(): token.isAdmin
  /\btoken\??\.(isAdmin|accountType|doctorSpecialty)\b/g,
  // const { isAdmin } = session.user
  /\{[^}]*\b(isAdmin|accountType|doctorSpecialty)\b[^}]*\}\s*=\s*\w+\??\.user\b/g,
];

// Reads that decide nothing on the server, with the reason.
const allowed: Record<string, string> = {
  // A first filter for the UI: it only picks a redirect. The admin page
  // (requireAdmin) and every /api/admin route check the database themselves.
  "proxy.ts": "redirect only",
  // The sender label in a stored file's name, not a permission.
  "app/api/telegram-thread/[telegramChatId]/upload-audio/route.ts": "file name label",
};

function serverFiles(): string[] {
  const files: string[] = ["proxy.ts"];
  for (const pattern of ["app/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"]) {
    for (const file of new Glob(pattern).scanSync({ cwd: webRoot })) {
      if (/\.test\.tsx?$/.test(file)) continue;
      const head = readFileSync(join(webRoot, file), "utf8").slice(0, 200);
      if (/^\s*["']use client["']/m.test(head)) continue;
      files.push(file);
    }
  }
  return files.sort();
}

export function cookieRightsReads(source: string): string[] {
  return FROM_COOKIE.flatMap((re) => source.match(re) ?? []);
}

test("server code reads no rights from the session cookie", () => {
  const files = serverFiles();
  expect(files.length).toBeGreaterThan(300);
  const problems: string[] = [];
  for (const file of files) {
    if (file in allowed) continue;
    const hits = cookieRightsReads(readFileSync(join(webRoot, file), "utf8"));
    if (hits.length) problems.push(`${file}: ${hits.join(", ")}`);
  }
  expect(problems).toEqual([]);
});

test("the rule finds the ways a cookie's rights are read", () => {
  expect(cookieRightsReads("if (!session?.user?.isAdmin) return a;")).toHaveLength(1);
  expect(cookieRightsReads("const t = session.user.accountType;")).toHaveLength(1);
  expect(cookieRightsReads("if (!token || !token.isAdmin) return r;")).toHaveLength(1);
  expect(cookieRightsReads("const { isAdmin, id } = session.user;")).toHaveLength(1);
  // The database's answer through lib/dal.ts is fine.
  expect(cookieRightsReads("if (!session.isAdmin) return a;")).toHaveLength(0);
  expect(cookieRightsReads("const { userId } = session;")).toHaveLength(0);
});

test("the allowed files still exist and still need the exception", () => {
  for (const file of Object.keys(allowed)) {
    const hits = cookieRightsReads(readFileSync(join(webRoot, file), "utf8"));
    expect(`${file}: ${hits.length}`).not.toBe(`${file}: 0`);
  }
});
