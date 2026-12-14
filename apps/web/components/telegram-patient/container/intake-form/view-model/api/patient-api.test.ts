import { describe, expect, test } from "bun:test";
import { intakeMeasurePayload } from "./patient-api";

describe("intakeMeasurePayload", () => {
  test("sends what was typed with its unit; feet and inches as inches", () => {
    expect(
      intakeMeasurePayload({
        heightEntry: { unit: "ft_in", value: "", feet: "5", inches: "4" },
        weightEntry: { unit: "[lb_av]", value: "132" },
      }),
    ).toEqual({ heightValue: 64, heightUnit: "[in_i]", weightValue: 132, weightUnit: "[lb_av]" });
    expect(intakeMeasurePayload({ heightEntry: { unit: "cm", value: "162,5" } })).toEqual({
      heightValue: 162.5,
      heightUnit: "cm",
    });
  });

  test("blank or unreadable answers are left out", () => {
    expect(
      intakeMeasurePayload({
        heightEntry: { unit: "cm", value: "" },
        weightEntry: { unit: "kg", value: "heavy" },
      }),
    ).toEqual({});
    expect(intakeMeasurePayload({})).toEqual({});
  });
});
