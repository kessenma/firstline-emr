// What the server stores, accepts and sends for an account type. Since the cutover the word
// for a clinician is `Clinician` (plan docs/features/specialties-and-demo-entry, D22; the shared
// half of this is packages/shared/src/patient/accountTypeWords.test.ts). The other stored
// names this file holds change with the cutover's columns.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import {
  ALL_CLINICIANS_CHAT_TITLE,
  ALL_STAFF_CHAT_TITLE,
  ALL_TRIAGE_CHAT_TITLE,
  groupChatTitleWord,
  isAccountGroupChatTitle,
} from "@firstline/shared/messaging";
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
    // Since the cutover the titles are stored as people read them; they are written in one
    // place (packages/shared/src/messaging/groupChatTitles.ts) and the server names them.
    for (const title of ["ALL_CLINICIANS_CHAT_TITLE", "ALL_TRIAGE_CHAT_TITLE", "ALL_STAFF_CHAT_TITLE"]) {
      expect(helpers).toContain(`title: ${title},`);
    }
    expect([ALL_CLINICIANS_CHAT_TITLE, ALL_TRIAGE_CHAT_TITLE, ALL_STAFF_CHAT_TITLE]).toEqual([
      "All Clinicians",
      "All Triage",
      "All Triage and Clinicians",
    ]);
    // The slug in an address keeps its name; it is not stored.
    expect(helpers).toContain('if (slug === "all-doctors") return ALL_CLINICIANS_CHAT_TITLE;');
    expect(helpers).not.toMatch(/"All (Doctors|Clinicians|Triage)/);
    // A title stored before the cutover is still a system group, and reads as today's.
    for (const [before, today] of [["All Doctors", ALL_CLINICIANS_CHAT_TITLE], ["All Triage and Doctors", ALL_STAFF_CHAT_TITLE]]) {
      expect(isAccountGroupChatTitle(before)).toBe(true);
      expect(groupChatTitleWord(before)).toBe(today);
      expect(isAccountGroupChatTitle(today)).toBe(true);
    }
    expect(isAccountGroupChatTitle("All Nurses")).toBe(false);
    expect(isAccountGroupChatTitle(null)).toBe(false);
  });

  test("the notice type for a specialty nobody holds is stored under its new name; the route keeps its own", () => {
    const route = read("app/api/notifications/specialty-no-doctors/route.ts");
    expect(route).toContain('type: "specialty_no_clinicians"');
    expect(route).not.toContain('type: "specialty_no_doctors"');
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
