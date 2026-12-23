// A patient with no date of birth in the web chart.
//
// The chart's patient object held the current moment as the date of birth when the patient's
// row had none (or one that cannot be read), and the prescription drawer showed it as "DoB:".
// Two more places built the same made-up date. No date must stay no date.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Patient } from "@/db/schema/patients";
import { chartPatientInfo } from "./chartPatientInfo";

const row = (dob: unknown) =>
  ({
    id: "p-1",
    firstName: "Made",
    lastName: "Up",
    city: "Amman",
    country: "Jordan",
    language: "English",
    gender: "Female",
    phone: { countryCode: "+962", phoneNumber: "790000000" },
    telegramChatId: null,
    careTeam: [],
    missionId: null,
    dob,
  }) as unknown as Patient;

describe("the chart's patient object", () => {
  test.each([
    ["none (null)", null],
    ["an empty text", ""],
    ["only spaces", "   "],
    ["a text that is not a date", "not a date"],
    ["not in the row at all", undefined],
  ])("stored date of birth is %s: it holds no date, not today", (_name, dob) => {
    const info = chartPatientInfo(row(dob), "p-1");
    expect(info.patientID).toBe("p-1");
    expect(info.dob).toBeNull();
  });

  test("a stored date of birth is local midnight of that calendar day, as before", () => {
    const dob = chartPatientInfo(row("1992-01-10T00:00:00.000Z"), "p-1").dob as Date;
    expect([dob.getFullYear(), dob.getMonth(), dob.getDate(), dob.getHours()]).toEqual([1992, 0, 10, 0]);
  });

  test("the other fields are as they were", () => {
    const info = chartPatientInfo(row(null), "p-1");
    expect({ ...info, dob: undefined }).toEqual({
      patientName: "Made Up",
      city: "Amman",
      country: "Jordan",
      language: "English",
      gender: "Female",
      dob: undefined,
      phone: { countryCode: "+962", phoneNumber: "790000000" },
      patientID: "p-1",
      telegramChatId: "",
      doctorEmail: undefined,
      missionId: undefined,
      leadSurgeon: null,
    });
  });
});

describe("nowhere in the web chart is a missing date of birth replaced by the current time", () => {
  const here = import.meta.dir;
  const files = [
    join(here, "chartPatientInfo.ts"),
    join(here, "PatientViewModelContext.tsx"),
    join(here, "Medications", "MedicationsView.tsx"),
    join(here, "..", "notifications", "UnassignedSpecialtyPatientModal.tsx"),
  ];

  test.each(files.map((f) => [f.slice(f.indexOf("components/")), f]))("%s", (_name, file) => {
    const made = readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"))
      .filter((line) => /\bdob\b/i.test(line) && /new Date\(\)|Date\.now\(\)/.test(line));
    expect(made).toEqual([]);
  });

  test("the chart builds its patient object in one place", () => {
    const context = readFileSync(join(here, "PatientViewModelContext.tsx"), "utf8");
    expect(context).toContain("setPatientInfo(chartPatientInfo(patientData, id))");
    expect(context).toMatch(/dob: Date \| null;/);
  });
});
