import { describe, expect, test } from "bun:test";
import { validateProfileInput } from "./validate";

describe("validateProfileInput", () => {
  test("only keys present are patched; empty strings clear", () => {
    const r = validateProfileInput({ name: "  Test   Clinic ", website: "" });
    expect(r.errors).toEqual({});
    expect(r.patch).toEqual({ name: "Test Clinic", website: null });
  });

  test("address keeps line breaks, trims lines", () => {
    const r = validateProfileInput({ address: " 1 Main St \r\n  Town  \n" });
    expect(r.patch.address).toBe("1 Main St\nTown");
  });

  test("email, phone and website checks", () => {
    const bad = validateProfileInput({ contactEmail: "nope", contactPhone: "call me", website: "javascript:alert(1)" });
    expect(Object.keys(bad.errors).sort()).toEqual(["contactEmail", "contactPhone", "website"]);
    const good = validateProfileInput({ contactEmail: "a@b.org", contactPhone: "+1 (555) 010-0000", website: "clinic.org/" });
    expect(good.errors).toEqual({});
    expect(good.patch.website).toBe("https://clinic.org");
  });

  test("length limits", () => {
    const r = validateProfileInput({ shortName: "x".repeat(41) });
    expect(r.errors.shortName).toContain("40");
  });

  test("colors are normalized or rejected; null clears", () => {
    const r = validateProfileInput({ primaryColor: "#ABC", secondaryColor: "blue" });
    expect(r.patch.primaryColor).toBe("#aabbcc");
    expect(r.errors.secondaryColor).toBeDefined();
    expect(validateProfileInput({ primaryColor: null }).patch).toEqual({ primaryColor: null });
  });

  test("booleans must be booleans", () => {
    expect(validateProfileInput({ showPoweredBy: "yes" }).errors.showPoweredBy).toBeDefined();
    expect(validateProfileInput({ brandPatientPages: true }).patch).toEqual({ brandPatientPages: true });
  });

  test("the switch that lets anesthesia leads change the two lists is on or off, and is left alone when not sent", () => {
    expect(validateProfileInput({ anesthesiaLeadsEditLists: true }).patch).toEqual({ anesthesiaLeadsEditLists: true });
    expect(validateProfileInput({ anesthesiaLeadsEditLists: false }).patch).toEqual({ anesthesiaLeadsEditLists: false });
    for (const not of ["on", 1, null]) expect(validateProfileInput({ anesthesiaLeadsEditLists: not }).errors.anesthesiaLeadsEditLists).toBeDefined();
    expect("anesthesiaLeadsEditLists" in validateProfileInput({ showPoweredBy: true }).patch).toBe(false);
  });

  test("mission file access takes one of the two choices", () => {
    expect(validateProfileInput({ missionFileAccess: "members" }).patch).toEqual({ missionFileAccess: "members" });
    expect(validateProfileInput({ missionFileAccess: "open_missions" }).patch).toEqual({
      missionFileAccess: "open_missions",
    });
    expect(validateProfileInput({ missionFileAccess: "everyone" }).errors.missionFileAccess).toBeDefined();
    expect(validateProfileInput({ missionFileAccess: null }).errors.missionFileAccess).toBeDefined();
  });

  test("two-factor reset policy takes one of the three choices", () => {
    for (const value of ["any_admin", "two_admins", "off"]) {
      expect(validateProfileInput({ twoFactorResetPolicy: value }).patch).toEqual({ twoFactorResetPolicy: value });
    }
    expect(validateProfileInput({ twoFactorResetPolicy: "nobody" }).errors.twoFactorResetPolicy).toBeDefined();
    expect(validateProfileInput({ twoFactorResetPolicy: null }).errors.twoFactorResetPolicy).toBeDefined();
  });

  test("non-object body", () => {
    expect(validateProfileInput(null).errors.body).toBeDefined();
  });

  test("the phones' offline code list is one of the two lists (Q93)", () => {
    expect(validateProfileInput({ phoneCodeList: "extended" }).patch).toEqual({ phoneCodeList: "extended" });
    expect(validateProfileInput({ phoneCodeList: "common" }).patch).toEqual({ phoneCodeList: "common" });
    expect(validateProfileInput({ phoneCodeList: "all" }).errors.phoneCodeList).toBeDefined();
    expect(validateProfileInput({ phoneCodeList: null }).errors.phoneCodeList).toBeDefined();
    expect(validateProfileInput({ name: "X" }).patch).not.toHaveProperty("phoneCodeList");
  });
});
