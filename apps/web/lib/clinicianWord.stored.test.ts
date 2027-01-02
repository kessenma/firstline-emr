// What the server stores, accepts and sends for an account type. Since the cutover the word
// for a clinician is `Clinician` (plan docs/features/specialties-and-demo-entry, D22; the shared
// half of this is packages/shared/src/patient/accountTypeWords.test.ts). The other stored
// names this file holds change with the cutover's columns.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { accountTypeEnum } from "@/db/schema/users";
import { DEMO_ROLES } from "@/lib/demo/info";
import { getFieldDisplayName, formatFieldValue } from "@/lib/profileUpdateHelpers";

const WEB = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(WEB, path), "utf8");

describe("stored and sent values", () => {
  test("the database's account types", () => {
    expect([...accountTypeEnum.enumValues]).toEqual(["Clinician", "Triage"]);
  });

  test("the demo's role words", () => {
    expect([...DEMO_ROLES]).toEqual(["admin", "doctor"]);
  });

  test("sign-up accepts the stored values and no new one", () => {
    const route = read("app/api/auth/signup/route.ts");
    // The two stored words come from @firstline/shared/user; this holds what they are.
    expect(route).toContain("if (!isStoredAccountType(accountType))");
    expect([CLINICIAN, TRIAGE]).toEqual(["Clinician", "Triage"]);
    expect(route).not.toContain('"Clinician"');
  });

  test("the group chats are made and found by their stored titles", () => {
    const helpers = read("lib/internal-messages-helpers.ts");
    for (const title of ['"All Doctors"', '"All Triage"', '"All Triage and Doctors"']) {
      expect(helpers).toContain(`title: ${title}`);
    }
    expect(helpers).toContain('if (slug === "all-doctors") return "All Doctors";');
    expect(helpers).not.toContain("All Clinicians");
  });

  test("the notice type and the route for a specialty nobody holds keep their names", () => {
    const route = read("app/api/notifications/specialty-no-doctors/route.ts");
    expect(route).toContain('type: "specialty_no_doctors"');
    expect(route).toContain("no clinicians available");
  });

  test("the exported staff list keeps its headings and values", () => {
    const csv = read("lib/admin/existingUsersCsv.ts");
    expect(csv).toContain('["Name", "Email", "User Type", "Approval Date", "Doctor Specialty", "Country"]');
    expect(csv).not.toContain("accountTypeWord");
  });
});

describe("texts the server writes say the word", () => {
  test("a profile request notice names the account type by its word, and the stored value nowhere", () => {
    expect(formatFieldValue("Clinician", "accountType")).toBe("Clinician");
    // A request written before the cutover holds the word from before: it reads the same.
    expect(formatFieldValue("Doctor", "accountType")).toBe("Clinician");
    expect(formatFieldValue("Triage", "accountType")).toBe("Triage");
    expect(formatFieldValue(["Spine"], "doctorSpecialty")).toBe("Spine");
    expect(formatFieldValue("Doctor")).toBe("Doctor");
    expect(getFieldDisplayName("doctorSpecialty")).toBe("Clinician Specialty");
  });
});
