// The intake form carries the person's month names onto the patient's record (PR-Q25).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readIntakeMonthNames } from "./intakeMonthNames";

describe("month names sent with the intake form", () => {
  test("a known set is saved on the record", () => {
    expect(readIntakeMonthNames({ monthNames: "ar-levant" })).toEqual({ monthNames: "ar-levant" });
    expect(readIntakeMonthNames({ monthNames: "numbers" })).toEqual({ monthNames: "numbers" });
  });

  test("nothing sent, null or junk leaves the record as it was", () => {
    for (const body of [{}, { monthNames: null }, { monthNames: "" }, { monthNames: "levant" }, { monthNames: 3 }, null]) {
      expect(readIntakeMonthNames(body as Record<string, unknown> | null)).toEqual({});
    }
  });

  test("the route writes it in the same update as the form's answers", () => {
    const source = readFileSync(join(import.meta.dir, "route.ts"), "utf8");
    const set = source.slice(source.indexOf(".update(patients)"), source.indexOf("hasSubmittedInfo: true"));
    expect(set).toContain("...readIntakeMonthNames(formData)");
  });
});
