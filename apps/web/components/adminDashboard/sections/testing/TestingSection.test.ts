// apps/web/components/adminDashboard/sections/testing/TestingSection.test.ts
//
// The Testing section as the server renders it, and the two rules about where it may appear:
// nothing a browser loads names it, and only the two server files that ask the switch use it.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TEST_ACCOUNTS_ON_NOTICE, type TestAccountSetView, type TestAccountsStatusResponse } from "@firstline/shared/test-accounts";
import { SEED_EMAIL_DOMAIN, otherPatientsWarning, statusOf } from "@/lib/testAccounts/overview";
import { TestAccountsNotice, TestingSection, endText, resultText, utcText } from "./TestingSection";

const WEB = join(import.meta.dir, "..", "..", "..", "..");
const NOW = new Date("2026-12-14T12:00:00.000Z");

const account = (email: string, lastUsedAt: string | null = null) => ({
  id: email,
  email,
  firstName: "Test",
  lastName: "Clinician 1",
  kind: "clinician" as const,
  admin: false,
  state: "approved" as const,
  specialties: [],
  lastUsedAt,
});

const mine: TestAccountSetView = {
  label: "run-1",
  expiresAt: "2026-12-14T14:00:00.000Z",
  kept: false,
  expired: false,
  createdAt: "2026-12-14T11:00:00.000Z",
  createdBy: "Amira Haddad",
  createdByKey: "rig",
  mine: true,
  lastUsedAt: "2026-12-14T11:30:00.000Z",
  accounts: [account("run-1.clinician1@testaccount.invalid", "2026-12-14T11:30:00.000Z")],
  patientCount: 4,
};
const theirs: TestAccountSetView = {
  ...mine,
  label: "bot",
  kept: true,
  expiresAt: null,
  createdAt: "2026-11-01T09:00:00.000Z",
  createdBy: "Omar Said",
  createdByKey: "ci",
  mine: false,
  lastUsedAt: "2026-11-20T12:00:00.000Z",
  accounts: [account("bot.clinician1@testaccount.invalid"), account("bot.clinician2@testaccount.invalid")],
  patientCount: 0,
};
const status = (sets: TestAccountSetView[], others = 0): TestAccountsStatusResponse =>
  statusOf(sets, NOW, others, { server: "https://test.emr.example.org", address: "https://test.emr.example.org" });
const render = (sets: TestAccountSetView[], extra: Partial<Parameters<typeof TestingSection>[0]> = {}) =>
  renderToStaticMarkup(createElement(TestingSection, { sets, status: status(sets), now: NOW, ...extra }));

describe("the counts and the warning", () => {
  test("counts sets and accounts, kept and stale ones, and names the kept set unused for longest", () => {
    const newer = { ...theirs, label: "bot-2", lastUsedAt: null, createdAt: "2026-12-10T09:00:00.000Z", accounts: [account("bot-2.triage1@testaccount.invalid")] };
    expect(status([mine, theirs, newer])).toEqual({
      server: "https://test.emr.example.org",
      on: true,
      address: "https://test.emr.example.org",
      sets: { total: 3, mine: 1, kept: 2, expired: 0, stale: 1 },
      accounts: { total: 4, limit: 200, kept: 3, keptLimit: 20 },
      staleAfterDays: 14,
      oldestUnusedKept: { label: "bot", since: "2026-11-20T12:00:00.000Z" },
      warnings: [],
    });
    expect(status([mine]).oldestUnusedKept).toBe(null);
    // A kept set never used counts from the day it was made.
    expect(status([newer]).oldestUnusedKept).toEqual({ label: "bot-2", since: "2026-12-10T09:00:00.000Z" });
  });

  test("the warning: only when other accounts made patient records, and never a refusal", () => {
    expect(otherPatientsWarning(0)).toBe(null);
    expect(otherPatientsWarning(1)).toStartWith("1 patient record here was made by accounts that are neither test accounts nor the seed's.");
    expect(otherPatientsWarning(12)).toStartWith("12 patient records here were made");
    expect(status([mine], 12).warnings).toHaveLength(1);
    expect(status([mine], 12).on).toBe(true);
  });

  test("the seed's e-mail domain is the seed's", async () => {
    const { DEMO_DOMAIN } = await import("@/lib/demo/seed");
    expect(SEED_EMAIL_DOMAIN).toBe(DEMO_DOMAIN);
  });
});

describe("the Testing section, as rendered", () => {
  test("says that test accounts are on, why, the counts, and each set with owner, end, last use and numbers", () => {
    const html = render([mine, theirs]);
    for (const text of [
      TEST_ACCOUNTS_ON_NOTICE,
      "ALLOW_TEST_ACCOUNTS_ON names this server&#x27;s own address (https://test.emr.example.org)",
      "https://docs.firstline.care/command-line/test-accounts/",
      "2 sets, 3 of 200 accounts. Kept (no end): 2 of 20 accounts. Unused for 14 days or more: 1 set.",
      "The kept set unused for longest is &quot;bot&quot;: nothing since 2026-11-20 12:00 UTC.",
      "Ends 2026-12-14 14:00 UTC",
      "Made 2026-12-14 11:00 UTC by Amira Haddad (key rig) (yours). Last used: 2026-12-14 11:30 UTC.",
      "1 account, 4 patients made.",
      "Kept: no end",
      "by Omar Said (key ci) (not yours). Last used: 2026-11-20 12:00 UTC.",
      "Unused for 14 days or more</span>",
      "bot.clinician2@testaccount.invalid</span>: clinician. Last used: never.",
    ]) {
      expect(html).toContain(text);
    }
  });

  test("Remove: a plain form per set; someone else's asks for the label and says it is logged", () => {
    const html = render([mine, theirs]);
    const forms = html.split("<form").slice(1).map((part) => part.slice(0, part.indexOf("</form>")));
    expect(forms).toHaveLength(2);
    for (const part of forms) {
      const tag = part.slice(0, part.indexOf(">"));
      expect(tag).toContain('action="/api/admin/test-accounts/remove"');
      expect(tag).toContain('method="post"');
    }
    expect(forms[0]).toContain('name="label" value="run-1"');
    expect(forms[0]).not.toContain('name="others"');
    expect(forms[0]).not.toContain('name="confirm"');
    expect(forms[1]).toContain('name="label" value="bot"');
    expect(forms[1]).toContain('name="others" value="yes"');
    expect(forms[1]).toMatch(/<input[^>]*name="confirm"[^>]*>/);
    expect(forms[1]).toMatch(/<input[^>]*required[^>]*name="confirm"|<input[^>]*name="confirm"[^>]*required/);
    expect(forms[1]).toContain("Omar Said (key ci) made this set, not you.");
    expect(forms[1]).toContain("written to the data exchange log");
    // No script and no handler: the section works as plain HTML.
    expect(html).not.toMatch(/<script|onclick=|onsubmit=/i);
  });

  test("no password anywhere, and it says so", () => {
    const html = render([mine, theirs]);
    expect(html).toContain("Passwords are never shown here.");
    expect(html).not.toMatch(/type="password"/);
    expect(html.match(/password/gi)?.length).toBe(1);
  });

  test("what the last form did is said once, in a sentence the server wrote", () => {
    expect(render([theirs], { result: "removed", resultLabel: "run-1" })).toContain("&quot;run-1&quot; was removed, with its accounts and what they made.");
    expect(render([theirs], { result: "confirm", resultLabel: "bot" })).toContain("the label typed did not match");
    expect(render([theirs], { result: "open" })).not.toContain("data-testing-result");
    expect(render([theirs], { result: "<b>anything</b>" })).not.toContain("anything");
    expect(resultText("gone", undefined)?.text).toStartWith("The set is no longer there.");
    for (const code of ["removed", "confirm", "not-yours", "gone", "refused"]) expect(resultText(code, "x")).not.toBe(null);
  });

  test("no set yet; a warning; a test account looking", () => {
    expect(render([])).toContain("No test accounts on this server.");
    expect(render([])).toContain("There is no kept set.");
    const warned = renderToStaticMarkup(createElement(TestingSection, { sets: [mine], status: status([mine], 3), now: NOW }));
    expect(warned).toContain('role="alert"');
    expect(warned).toContain("3 patient records here were made by accounts that are neither test accounts nor the seed");
    const asTest = render([], { viewerIsTestAccount: true });
    expect(asTest).toContain("A test account can&#x27;t see or remove test accounts.");
    expect(asTest).not.toContain("<form");
  });

  test("times and ends read the same for every admin", () => {
    expect(utcText("2026-12-14T09:05:59.123Z")).toBe("2026-12-14 09:05 UTC");
    expect(utcText(null)).toBe("never");
    expect(endText({ kept: true, expired: false, expiresAt: null })).toBe("Kept: no end");
    expect(endText({ kept: false, expired: true, expiresAt: "2026-12-14T09:05:00.000Z" })).toBe("Ended 2026-12-14 09:05 UTC");
  });

  test("the notice for admins is the one sentence", () => {
    const html = renderToStaticMarkup(createElement(TestAccountsNotice));
    expect(html).toContain(TEST_ACCOUNTS_ON_NOTICE);
    expect(html).toContain('role="status"');
  });
});

describe("where the section may appear", () => {
  const SKIP = new Set(["node_modules", ".next", "public", "coverage", "dist"]);
  function sources(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      if (SKIP.has(name)) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) sources(full, out);
      else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) out.push(full);
    }
    return out;
  }
  const files = [...sources(join(WEB, "app")), ...sources(join(WEB, "components")), ...sources(join(WEB, "lib")), ...sources(join(WEB, "utils"))];
  const text = (file: string) => readFileSync(file, "utf8");
  const isBrowserFile = (file: string) => /^\s*(\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(text(file));

  test("no file a browser loads names test accounts, by import or by word", () => {
    const browser = files.filter(isBrowserFile);
    expect(browser.length).toBeGreaterThan(100);
    const named = browser.filter((file) => /test-accounts|testAccounts|TestAccounts|test accounts|TestingSection/i.test(text(file)));
    expect(named.map((file) => relative(WEB, file))).toEqual([]);
  });

  test("the section's own files are not browser files, and the dashboard's list of sections does not hold it", () => {
    for (const file of ["components/adminDashboard/sections/testing/TestingSection.tsx", "lib/testAccounts/dashboardSection.tsx"]) {
      expect(`${file}: ${isBrowserFile(join(WEB, file))}`).toBe(`${file}: false`);
    }
    const registry = text(join(WEB, "components", "adminDashboard", "sectionRegistry.ts"));
    expect(/testing\/|TestingSection|"testing"/.test(registry)).toBe(false);
  });

  test("only the admin page and the root layout ask for it, and both ask the switch first", () => {
    const users = files
      .filter((file) => /dashboardSection["']|sections\/testing\/TestingSection["']/.test(text(file)))
      .map((file) => relative(WEB, file))
      .sort();
    expect(users).toEqual(["app/admin/page.tsx", "app/layout.tsx", "lib/testAccounts/dashboardSection.tsx"]);
    for (const file of ["app/admin/page.tsx", "app/layout.tsx"]) {
      const source = text(join(WEB, file));
      const call = source.search(/await (testingDashboardSection|testAccountsNotice)\(/);
      const asked = source.lastIndexOf("testAccountsOn()", call);
      // The call sits right under the question: nothing but a comment may come between them.
      const between = asked >= 0 ? source.slice(asked + "testAccountsOn()".length, call).replace(/\/\/[^\n]*\n/g, "") : "x".repeat(999);
      expect(`${file}: asks the switch right before the call: ${between.length < 60}`).toBe(`${file}: asks the switch right before the call: true`);
    }
  });
});
