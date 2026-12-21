import { describe, expect, test } from "bun:test";
import { mayResetForm, profileLoadKey, profilePatchBody } from "./profilePatch";

const loaded = {
  firstName: "Made",
  lastName: "Up",
  dob: "1980-01-01",
  gender: "Female",
  countries: ["Jordan"],
  languages: ["Arabic", "English"],
  doctorSpecialty: ["Spine"],
  accountType: "Doctor",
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

  test("ignores fields the forms don't change (id, email, image)", () => {
    expect(profilePatchBody({ ...loaded, email: "a" } as never, { ...loaded, email: "b" } as never)).toEqual({});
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
