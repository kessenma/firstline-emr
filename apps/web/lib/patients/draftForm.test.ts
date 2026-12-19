import { describe, expect, test } from "bun:test";
import { draftToFormValues } from "./draftForm";

describe("draftToFormValues", () => {
  test("keeps the date of birth as the calendar date the date field reads", () => {
    const values = draftToFormValues(
      { firstName: "Zz Rana", dob: "1985-03-14T05:00:00.000Z", specialties: ["Spine"] },
      "General",
    );
    expect(values.dob).toBe("1985-03-14");
    expect(values.specialty).toBe("Spine");
  });

  test("dates written from east of UTC keep their day too", () => {
    expect(draftToFormValues({ dob: "1985-03-13T22:00:00.000Z" }, "General").dob).toBe("1985-03-14");
  });

  test("no date of birth stays empty; phone stored as JSON text becomes an object", () => {
    const values = draftToFormValues(
      { dob: null, phone: JSON.stringify(JSON.stringify({ countryCode: "+962", phoneNumber: "791234567" })) },
      "General",
    );
    expect(values.dob).toBe("");
    expect(values.phone).toEqual({ countryCode: "+962", phoneNumber: "791234567" });
    expect(values.language).toBe("English");
    expect(values.specialty).toBe("General");
  });
});
