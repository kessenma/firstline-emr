// What the server stores, accepts and sends for an account type is `Doctor`, as before the word
// "Clinician" came to the screens (plan docs/features/specialties-and-demo-entry, D9; the shared
// half of this is packages/shared/src/patient/accountTypeWords.test.ts).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import { accountTypeEnum } from "@/db/schema/users";
import { DEMO_ROLES } from "@/lib/demo/info";
import { getFieldDisplayName, formatFieldValue } from "@/lib/profileUpdateHelpers";

const WEB = join(import.meta.dir, "..");
const read = (path: string) => readFileSync(join(WEB, path), "utf8");

describe("stored and sent values stay as they were", () => {
  test("the database's account types", () => {
    expect([...accountTypeEnum.enumValues]).toEqual(["Doctor", "Triage"]);
  });

  test("the demo's role words", () => {
    expect([...DEMO_ROLES]).toEqual(["admin", "doctor"]);
  });

  test("sign-up accepts the stored values and no new one", () => {
    const route = read("app/api/auth/signup/route.ts");
    // The two stored words come from @firstline/shared/user; this holds what they are.
    expect(route).toContain('[CLINICIAN, TRIAGE, "Evac"].includes(accountType)');
    expect([CLINICIAN, TRIAGE]).toEqual(["Doctor", "Triage"]);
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
    expect(formatFieldValue("Doctor", "accountType")).toBe("Clinician");
    expect(formatFieldValue("Triage", "accountType")).toBe("Triage");
    expect(formatFieldValue(["Spine"], "doctorSpecialty")).toBe("Spine");
    expect(formatFieldValue("Doctor")).toBe("Doctor");
    expect(getFieldDisplayName("doctorSpecialty")).toBe("Clinician Specialty");
  });
});
