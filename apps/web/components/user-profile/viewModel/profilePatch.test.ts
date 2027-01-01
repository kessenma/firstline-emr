import { describe, expect, test } from "bun:test";
import { mayResetForm, profileLoadKey, profilePatchBody, profileSaveBody } from "./profilePatch";
import { CLINICIAN } from "@firstline/shared/user";

const loaded = {
  firstName: "Made",
  lastName: "Up",
  dob: "1980-01-01",
  gender: "Female",
  countries: ["Jordan"],
  languages: ["Arabic", "English"],
  doctorSpecialty: ["Spine"],
  accountType: CLINICIAN,
};

describe("profilePatchBody (ST-21)", () => {
  test("a city-style edit sends only that field, never the loaded account type", () => {
    const body = profilePatchBody(loaded, { ...loaded, languages: ["Arabic"] });
    expect(body).toEqual({ languages: ["Arabic"] });
    expect(body).not.toHaveProperty("accountType");
  });

  test("an account type the person picked is sent", () => {
    expect(profilePatchBody(loaded, { ...loaded, accountType: "Triage" })).toEqual({ accountType: "Triage" });
  });

  test("nothing changed: empty body (empty, null and missing count as the same)", () => {
    expect(profilePatchBody({ ...loaded, dob: null as unknown as string }, { ...loaded, dob: "" })).toEqual({});
    expect(profilePatchBody(loaded, { ...loaded })).toEqual({});
  });

  test("language levels: a new level is sent; the same levels in another order, {} or null are not", () => {
    const withLevels = { ...loaded, languageLevels: { Arabic: "native", English: "fluent" } };
    expect(profilePatchBody(withLevels, { ...withLevels, languageLevels: { Arabic: "native", English: "basic" } })).toEqual({
      languageLevels: { Arabic: "native", English: "basic" },
    });
    expect(profilePatchBody(withLevels, { ...withLevels, languageLevels: { English: "fluent", Arabic: "native" } })).toEqual({});
    expect(profilePatchBody({ ...loaded, languageLevels: null }, { ...loaded, languageLevels: {} })).toEqual({});
    expect(profileSaveBody(loaded, { ...loaded, languageLevels: { Arabic: "native" } }, false)).toEqual({
      languageLevels: { Arabic: "native" },
    });
  });

  test("ignores fields the forms don't change (id, email, image)", () => {
    expect(profilePatchBody({ ...loaded, email: "a" } as never, { ...loaded, email: "b" } as never)).toEqual({});
  });
});

describe("profileSaveBody (Phase 6: account type and specialties need an admin)", () => {
  const edited = { ...loaded, firstName: "Nora", accountType: "Triage", doctorSpecialty: ["Spine", "Foot & Ankle"] };

  test("a non-admin's save never carries account type or specialties", () => {
    expect(profileSaveBody(loaded, edited, false)).toEqual({ firstName: "Nora" });
    expect(profileSaveBody(loaded, { ...loaded, accountType: "Triage" }, false)).toEqual({});
  });

  test("an admin's save does", () => {
    expect(profileSaveBody(loaded, edited, true)).toEqual({
      firstName: "Nora",
      accountType: "Triage",
      doctorSpecialty: ["Spine", "Foot & Ankle"],
    });
  });
});

describe("profile load (ST-19)", () => {
  test("keyed on the user id only, so a new session object on tab focus doesn't reload", () => {
    expect(profileLoadKey("authenticated", "u1")).toBe("u1");
    expect(profileLoadKey("loading", "u1")).toBeNull();
    expect(profileLoadKey("authenticated", undefined)).toBeNull();
  });

  test("a load never resets a form being edited", () => {
    expect(mayResetForm(true)).toBe(false);
    expect(mayResetForm(false)).toBe(true);
  });
});
