// Until the cutover, every writer stores `Doctor` for a clinician and nothing stores
// `Clinician` (plan docs/features/specialties-and-demo-entry, phase G1). Readers already accept
// both words (isClinician); this file holds the other half: what is written.
//
// Three things make it so, and each is held here:
//   1. the database's enum has two values, so the database refuses any other word from every
//      writer there is or will be: sign-up, admin create and edit, an approved profile request,
//      the demo's entry and seed, a restore, raw SQL (the refusal itself is tried against a
//      real database in accountWords.db.test.ts);
//   2. the constant writers use, CLINICIAN, is `Doctor`;
//   3. each writer takes its value from that constant or checks it against the stored list.
//
// The words are written out here on purpose: this file holds the helper to them.
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  CLINICIAN,
  STORED_ACCOUNT_TYPES,
  TRIAGE,
  checkGatedValue,
  isClinician,
  isStoredAccountType,
} from "@firstline/shared/user";
import { accountTypeEnum } from "@/db/schema/users";
import { DEMO_KINDS } from "@/lib/demo/info";
import { readDemoChoice } from "@/lib/demo/entryChoice";

const WEB = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(WEB, path), "utf8");

/**
 * Every source file of apps/web that inserts or updates `users` and names the account type.
 * "writes": it stores an account type, and `from` says where the value comes from.
 * "reads": it writes other columns and only reads the type.
 * A new file of this kind fails the test until it is placed here.
 */
const USERS_WRITERS: Record<string, { does: "writes" | "reads"; from: string }> = {
  "app/api/auth/signup/route.ts": { does: "writes", from: "the request, after the list check held below" },
  "app/api/admin/POST/create-user/route.ts": { does: "writes", from: "the admin's form, which offers the constants; the enum refuses the rest" },
  "app/api/user/[id]/route.ts": { does: "writes", from: "the request, after checkGatedValue" },
  "app/api/admin/profile-update-requests/[requestId]/route.ts": { does: "writes", from: "the approved request, after checkGatedValue" },
  "lib/demo/visitors.ts": { does: "writes", from: "DEMO_KINDS and the seeded account it copies" },
  "lib/demo/seed.ts": { does: "writes", from: "the seed's own list, written with the constants" },
  "lib/demo/telehealthClinicians.ts": { does: "writes", from: "the constant CLINICIAN: a telehealth demo visitor's made-up clinicians" },
  "lib/testAccounts/create.ts": { does: "writes", from: "the constants, picked by the set's kind after planFromRequest checked it" },
  "app/api/admin-signup/send-follow-up/route.ts": { does: "reads", from: "writes the confirmation token" },
  "app/api/auth/webauthn/authenticate/verify/route.ts": { does: "reads", from: "writes the last sign-in" },
  "app/api/upload-license/route.ts": { does: "reads", from: "writes the licence files" },
  "app/api/user-settings/[id]/route.ts": { does: "reads", from: "writes profile fields that are not gated" },
  "app/api/user/change-password/route.ts": { does: "reads", from: "writes the password" },
  "lib/auth.ts": { does: "reads", from: "writes the last sign-in" },
  "db/testSetup.ts": { does: "writes", from: "a hand-run check script that makes one test account; its word is on the guard's list" },
};

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

describe("what is stored for an account's type since the cutover", () => {
  test("the database knows two words, and they are the two the code writes", () => {
    expect([...accountTypeEnum.enumValues]).toEqual(["Clinician", "Triage"]);
    expect(read("db/baseline/schema.sql")).toContain(
      `CREATE TYPE "public"."account_type" AS ENUM('Clinician', 'Triage');`,
    );
    expect(CLINICIAN).toBe("Clinician");
    expect(TRIAGE).toBe("Triage");
    expect([...STORED_ACCOUNT_TYPES]).toEqual([...accountTypeEnum.enumValues]);
  });

  test("the word from before the rename is read as a clinician and cannot be written", () => {
    expect(isClinician("Doctor")).toBe(true);
    expect(isStoredAccountType("Doctor")).toBe(false);
    expect((accountTypeEnum.enumValues as readonly string[]).includes("Doctor")).toBe(false);
  });

  test("admin edits, profile requests and their approval accept the stored words only", () => {
    expect(checkGatedValue("accountType", "Clinician")).toEqual({ ok: true, value: "Clinician" });
    expect(checkGatedValue("accountType", "Triage")).toEqual({ ok: true, value: "Triage" });
    for (const word of ["Doctor", "doctor", "clinician", "Evac", "Nurse", "Unknown", "", null]) {
      expect(checkGatedValue("accountType", word).ok).toBe(false);
    }
    // That the routes run a value through this check before storing it is held by their own
    // tests (app/api/user/userProfileRoutes.test.ts, profileChangeRequests.test.ts) and, against
    // a real database, by lib/demo/seededAccounts.db.test.ts.
  });

  test("sign-up accepts the stored words and no new one", () => {
    const route = read("app/api/auth/signup/route.ts");
    expect(route).toContain("if (!isStoredAccountType(accountType))");
    expect(route).not.toContain("Clinician");
    expect(route).not.toContain("Doctor\"");
  });

  test("the forms that offer an account type offer the constants", () => {
    expect(read("components/auth/signup/1UserTypeForm.tsx")).toContain("([CLINICIAN, TRIAGE] as const).map(");
    expect(read("components/adminDashboard/sections/ChangeAccountTypeView.tsx")).toContain(
      "([CLINICIAN, TRIAGE] as const).map(",
    );
    expect(read("components/adminDashboard/sections/user-creation/AdminUserCreationView.tsx")).toContain(
      "([CLINICIAN, TRIAGE] as const).map(",
    );
  });

  test("the demo's entry gives a visitor one of the stored words", () => {
    expect(DEMO_KINDS.map((k) => `${k.role} ${k.accountType}`)).toEqual(["triage Triage", "doctor Clinician", "anesthesia Clinician"]);
    const clinician = readDemoChoice({ role: "doctor", adminRights: false, specialty: "Spine" });
    expect(clinician).toMatchObject({ ok: true, choice: { accountType: "Clinician" } });
    expect(readDemoChoice({ role: "anesthesia", adminRights: false })).toMatchObject({ ok: true, choice: { accountType: "Clinician" } });
    const triage = readDemoChoice({ role: "triage", adminRights: true });
    expect(triage).toMatchObject({ ok: true, choice: { accountType: "Triage" } });
    // A request cannot name an account type of its own.
    expect(readDemoChoice({ role: "Clinician", adminRights: false, specialty: "Spine" }).ok).toBe(false);
  });

  test("every file that writes users and names the account type is placed above", () => {
    const found = sourceFiles(WEB)
      .filter((full) => {
        const source = readFileSync(full, "utf8");
        return /\.(insert|update)\(\s*[\w.]*\busers\s*\)/.test(source) && /\baccountType\b/.test(source);
      })
      .map((full) => relative(WEB, full))
      .sort();
    expect(found).toEqual(Object.keys(USERS_WRITERS).sort());
    for (const [file, entry] of Object.entries(USERS_WRITERS)) {
      expect(entry.from.length).toBeGreaterThan(10);
      // No writer spells the new word.
      if (entry.does === "writes") expect(`${file}: ${/["'`]Clinician["'`]/.test(read(file))}`).toBe(`${file}: false`);
    }
  });
});
