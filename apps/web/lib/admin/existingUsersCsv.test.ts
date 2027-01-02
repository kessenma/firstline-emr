import { describe, expect, test } from "bun:test";
import { existingUsersCsv, usersFromExistingUsersAnswer } from "./existingUsersCsv";
import { CLINICIAN } from "@firstline/shared/user";

describe("existingUsersCsv", () => {
  test("one row per user, lists joined, quotes escaped", () => {
    const csv = existingUsersCsv([
      {
        firstName: "Sara",
        lastName: 'Haddad "Sam"',
        email: "sara@example.test",
        accountType: CLINICIAN,
        approvalDate: "2026-12-01T00:00:00.000Z",
        doctorSpecialty: ["Spine", "Joints"],
        countries: ["Jordan"],
      },
      { firstName: "Ali", email: "ali@example.test", accountType: "Triage", doctorSpecialty: [], countries: null },
    ]);
    expect(csv.split("\n")).toEqual([
      "Name,Email,User Type,Approval Date,Doctor Specialty,Country",
      '"Sara Haddad ""Sam""","sara@example.test","Clinician","2026-12-01T00:00:00.000Z","Spine, Joints","Jordan"',
      '"Ali","ali@example.test","Triage","N/A","N/A","N/A"',
    ]);
  });
});

describe("usersFromExistingUsersAnswer", () => {
  test("reads the users array and refuses anything else", () => {
    expect(usersFromExistingUsersAnswer({ users: [{ email: "a" }] })).toEqual([{ email: "a" }]);
    expect(() => usersFromExistingUsersAnswer([{ email: "a" }])).toThrow();
    expect(() => usersFromExistingUsersAnswer(null)).toThrow();
  });
});
