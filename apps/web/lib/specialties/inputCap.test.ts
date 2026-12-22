// The ceiling on specialty names a sign-up or an admin-made account may send, and that the two
// routes ask it before they store anything.
import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  SPECIALTY_INPUT_MAX_LENGTH,
  SPECIALTY_INPUT_MAX_NAMES,
  specialtyInputWithinCap,
} from "./inputCap";

describe("the ceiling on specialty names in a request", () => {
  it("lets through what the forms send: nothing, an empty list, one or two names", () => {
    expect(specialtyInputWithinCap(undefined)).toBe(true);
    expect(specialtyInputWithinCap(null)).toBe(true);
    expect(specialtyInputWithinCap([])).toBe(true);
    expect(specialtyInputWithinCap("")).toBe(true);
    expect(specialtyInputWithinCap(["Trauma"])).toBe(true);
    expect(specialtyInputWithinCap(["Foot & Ankle", "Hand & Upper Extremity"])).toBe(true);
    expect(specialtyInputWithinCap(Array.from({ length: SPECIALTY_INPUT_MAX_NAMES }, (_, i) => `n${i}`))).toBe(true);
  });

  it("refuses a long list, a long name, and anything that is not a list of text", () => {
    expect(specialtyInputWithinCap(Array.from({ length: SPECIALTY_INPUT_MAX_NAMES + 1 }, (_, i) => `n${i}`))).toBe(false);
    expect(specialtyInputWithinCap(["x".repeat(SPECIALTY_INPUT_MAX_LENGTH + 1)])).toBe(false);
    expect(specialtyInputWithinCap("Trauma")).toBe(false);
    expect(specialtyInputWithinCap([1, 2])).toBe(false);
    expect(specialtyInputWithinCap([["Trauma"]])).toBe(false);
    expect(specialtyInputWithinCap({ 0: "Trauma" })).toBe(false);
  });

  it("both routes that store names as they come ask it before the first database call", () => {
    const web = join(import.meta.dir, "..", "..");
    for (const route of ["app/api/auth/signup/route.ts", "app/api/admin/POST/create-user/route.ts"]) {
      const source = readFileSync(join(web, route), "utf8");
      const asked = source.indexOf("specialtyInputWithinCap(doctorSpecialty)");
      const firstQuery = source.search(/\bdb\s*\.\s*(query|select|insert|update|delete|transaction)\b/);
      expect(asked).toBeGreaterThan(-1);
      expect(firstQuery).toBeGreaterThan(-1);
      expect(asked).toBeLessThan(firstQuery);
    }
  });
});
