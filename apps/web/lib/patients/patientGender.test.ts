import { describe, expect, test } from "bun:test";
import type { Patient } from "@/db/schema/patients";
import { PatientInfoViewModel } from "@/components/patient-chart/patient-info/PatientInfoViewModel";
import { chartSaveBody, parseGenderUpdate } from "./patientGender";

const patient = {
  id: "3ac9a1d5-0000-4000-8000-000000000001",
  firstName: "Zz Mahmoud",
  lastName: "Gendertest",
  gender: "Male",
  genderPreference: "No preference",
  dob: new Date("1992-01-10T00:00:00.000Z"),
} as unknown as Patient;

describe("chart save keeps gender and gender preference apart", () => {
  test("the chart reads gender from gender, not from genderPreference", () => {
    const details = new PatientInfoViewModel(patient).getExpandedDetails();
    expect(details.gender).toBe("Male");
    expect(details.genderPreference).toBe("No preference");
  });

  test("a patient with only a preference sends no gender", () => {
    const details = new PatientInfoViewModel({ ...patient, gender: null } as unknown as Patient)
      .getExpandedDetails();
    const body = chartSaveBody({ ...details, city: "Amman", country: "Jordan" }, "1992-01-10");
    expect("gender" in body).toBe(false);
    expect(body.genderPreference).toBe("No preference");
    expect(body.dob).toBe("1992-01-10");
  });

  test("placeholders and preferences never go out as gender", () => {
    for (const gender of ["No preference", "Not specified", "", undefined, "male"]) {
      expect("gender" in chartSaveBody({ gender, city: "", country: "" }, undefined)).toBe(false);
    }
    expect(chartSaveBody({ gender: "Female", city: null, country: null }, undefined)).toMatchObject({
      gender: "Female",
      city: "",
      country: "",
    });
  });

  test("the PATCH routes accept the patient_gender values or empty and reject anything else", () => {
    expect(parseGenderUpdate(undefined)).toEqual({ ok: true, value: undefined });
    expect(parseGenderUpdate(null)).toEqual({ ok: true, value: null });
    expect(parseGenderUpdate("")).toEqual({ ok: true, value: null });
    expect(parseGenderUpdate("Female")).toEqual({ ok: true, value: "Female" });
    expect(parseGenderUpdate("Other")).toEqual({ ok: true, value: "Other" });
    expect(parseGenderUpdate("Prefer not to say")).toEqual({ ok: true, value: "Prefer not to say" });
    for (const bad of ["No preference", "Not specified", "female", 1]) {
      expect(parseGenderUpdate(bad).ok).toBe(false);
    }
  });
});
