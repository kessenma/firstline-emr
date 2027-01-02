// apps/web/components/user-profile/profileChangeRequests.test.ts
//
// Own profile, edge audit Phase 6: a non-admin sees account type and specialties read-only
// with "Request a change" (even while editing the rest); an admin keeps the pickers. The
// log's note for a request is checked in @firstline/shared/user.

import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FormProvider, useForm } from "react-hook-form";

import { ProfileFields } from "./ProfileFields";
import { DoctorSpecialties } from "./DoctorSpecialties";
import { CLINICIAN, CLINICIAN_WORDS } from "@firstline/shared/user";

const profile = {
  id: "u1",
  email: "noor@example.test",
  firstName: "Noor",
  lastName: "Test",
  accountType: CLINICIAN,
  doctorSpecialty: ["Spine"],
  languages: ["English"],
  countries: ["Jordan"],
  gender: "Female",
  dob: null,
} as never;

function renderFields(canEditAccountType: boolean): string {
  function Wrapper() {
    const methods = useForm({ defaultValues: profile as Record<string, unknown> });
    return React.createElement(
      FormProvider,
      methods as never,
      React.createElement(ProfileFields, {
        profile,
        isEditing: true,
        isAdmin: false,
        register: methods.register,
        canEditAccountType,
        accountTypeExtra: canEditAccountType
          ? null
          : React.createElement("button", { type: "button" }, "Request a change"),
      }),
    );
  }
  return renderToStaticMarkup(React.createElement(Wrapper));
}

describe("own profile: account type", () => {
  test("a non-admin editing the profile gets no account type picker, and a request button", () => {
    const admin = renderFields(true);
    const other = renderFields(false);
    expect(admin).not.toContain("Request a change");
    expect(other).toContain(">Request a change</button>");
    // The admin's form has a picker for the field; the other one shows the value only.
    const pickers = (html: string) => (html.match(/role="combobox"/g) ?? []).length;
    expect(pickers(admin)).toBe(pickers(other) + 1);
    // The stored word reads "Clinician"; the word from before the cutover is nowhere.
    expect(other).toContain("Clinician");
    for (const word of CLINICIAN_WORDS) if (word !== CLINICIAN) expect(other).not.toContain(word);
  });
});

describe("own profile: specialties", () => {
  const base = {
    specialties: ["Spine"] as never,
    handleSpecialtyChange: () => {},
    handleRemoveSpecialty: () => {},
    handleAddSpecialty: () => {},
  };

  test("read-only with the footer (the request button)", () => {
    const html = renderToStaticMarkup(
      React.createElement(DoctorSpecialties, {
        ...base,
        isEditing: false,
        footer: React.createElement("button", { type: "button" }, "Request a change"),
      }),
    );
    expect(html).toContain("Spine");
    expect(html).toContain(">Request a change</button>");
    expect(html).not.toContain("Add Specialty");
  });

  test("an admin editing gets the pickers and Add", () => {
    const html = renderToStaticMarkup(React.createElement(DoctorSpecialties, { ...base, isEditing: true }));
    expect(html).toContain("Add Specialty");
  });
});
