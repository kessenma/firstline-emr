import { describe, expect, test } from "bun:test";
import { readIntakeMeasures } from "./intakeMeasures";

describe("readIntakeMeasures", () => {
  test("stores what the patient typed with its unit", () => {
    expect(
      readIntakeMeasures({ firstName: "Test", heightValue: 67, heightUnit: "[in_i]", weightValue: "150", weightUnit: "[lb_av]" }),
    ).toEqual({ ok: true, value: { heightValue: 67, heightUnit: "[in_i]", weightValue: 150, weightUnit: "[lb_av]" } });
  });

  test("blank answers are skipped, never cleared", () => {
    expect(readIntakeMeasures({ heightValue: "", heightUnit: "cm", weightValue: null, weightUnit: "kg" })).toEqual({
      ok: true,
      value: {},
    });
    expect(readIntakeMeasures(undefined)).toEqual({ ok: true, value: {} });
  });

  test("other fields in the body are ignored; bad values refused", () => {
    expect(readIntakeMeasures({ bmi: "30", heightValue: 170, heightUnit: "cm" })).toEqual({
      ok: true,
      value: { heightValue: 170, heightUnit: "cm" },
    });
    expect(readIntakeMeasures({ weightValue: -3, weightUnit: "kg" }).ok).toBe(false);
    expect(readIntakeMeasures({ weightValue: 70, weightUnit: "st" }).ok).toBe(false);
  });
});
