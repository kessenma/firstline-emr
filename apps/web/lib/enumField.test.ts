// A request value on its way into a Postgres enum column (lib/enumField.ts): in the
// column's own list or refused with a sentence that names the field.
import { describe, expect, test } from "bun:test";
import { patientCareTeam, patients } from "@/db/schema";
import { enumValueProblem } from "./enumField";

describe("enumValueProblem", () => {
  test("every value of the column's own list may be stored", () => {
    for (const role of patientCareTeam.role.enumValues) {
      expect(enumValueProblem("role", role, patientCareTeam.role)).toBeNull();
    }
    for (const priority of patients.priority.enumValues) {
      expect(enumValueProblem("priority", priority, patients.priority)).toBeNull();
    }
  });

  test("a value outside the list is refused, naming the field and the list", () => {
    expect(enumValueProblem("role", "Surgeon", patientCareTeam.role)).toBe(
      "role must be one of: surgeon, assistant, consulting, triage, coordinator",
    );
    expect(enumValueProblem("priority", "not a priority", patients.priority)).toContain("priority must be one of: ");
  });

  test("anything that is not text is refused", () => {
    for (const value of [1, true, {}, ["surgeon"], ""]) {
      expect(enumValueProblem("role", value, patientCareTeam.role)).not.toBeNull();
    }
  });

  test("null clears a column that may be empty and is refused for one that may not", () => {
    expect(patients.priority.notNull).toBe(false);
    expect(enumValueProblem("priority", null, patients.priority)).toBeNull();
    expect(patientCareTeam.role.notNull).toBe(true);
    expect(enumValueProblem("role", null, patientCareTeam.role)).not.toBeNull();
  });
});
