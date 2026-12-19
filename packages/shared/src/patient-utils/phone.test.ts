import { describe, expect, test } from "bun:test";
import { decodeJsonText, formatPatientPhone, parsePatientPhone } from "./phone";

const obj = { countryCode: "+962", phoneNumber: "791234567" };
const once = JSON.stringify(obj); // what the local database holds
const twice = JSON.stringify(once); // what older phone uploads stored on the server

describe("parsePatientPhone", () => {
  test("object, JSON text and double-encoded JSON text give the same phone", () => {
    expect(parsePatientPhone(obj)).toEqual(obj);
    expect(parsePatientPhone(once)).toEqual(obj);
    expect(parsePatientPhone(twice)).toEqual(obj);
  });

  test("empty values are null", () => {
    for (const v of [null, undefined, "", "  ", "{}", { countryCode: "", phoneNumber: "" }]) {
      expect(parsePatientPhone(v)).toBeNull();
    }
  });

  test("a bare number string keeps its leading zero", () => {
    expect(parsePatientPhone("0591234567")).toEqual({ countryCode: "", phoneNumber: "0591234567" });
  });

  test("unparseable JSON-looking text is shown as written", () => {
    expect(parsePatientPhone("{broken")).toEqual({ countryCode: "", phoneNumber: "{broken" });
  });
});

describe("formatPatientPhone", () => {
  test("joins code and number", () => {
    expect(formatPatientPhone(twice)).toBe("+962 791234567");
    expect(formatPatientPhone({ countryCode: "", phoneNumber: "791234567" })).toBe("791234567");
    expect(formatPatientPhone(null)).toBe("");
  });
});

describe("decodeJsonText", () => {
  test("decodes arrays and nested strings, leaves other text alone", () => {
    expect(decodeJsonText('["Spine"]')).toEqual(["Spine"]);
    expect(decodeJsonText(JSON.stringify('["Spine"]'))).toEqual(["Spine"]);
    expect(decodeJsonText("Spine")).toBe("Spine");
    expect(decodeJsonText(42)).toBe(42);
  });
});
