import { describe, expect, test } from "bun:test";
import {
  genderFromFhir,
  genderToFhir,
  joinPhone,
  patientFromFhir,
  patientToFhir,
  splitPhone,
} from "./patient";
import type { Patient } from "./types";
import patientFull from "./__fixtures__/firstline/patient-full.json";
import patientEmpty from "./__fixtures__/firstline/patient-empty.json";
import incomingPatient from "./__fixtures__/firstline/incoming-patient.json";
import { buildFixtureOutputs } from "./scripts/fixtureOutputs";

const ctx = { serverUrl: "https://emr.example.org/" };
const base = { id: "11111111-1111-4111-8111-111111111111" };

describe("gender", () => {
  const cases: Array<[string | null | undefined, string]> = [
    ["Male", "male"],
    ["Female", "female"],
    ["Other", "other"],
    ["Prefer not to say", "other"],
    ["", "unknown"],
    ["   ", "unknown"],
    [null, "unknown"],
    [undefined, "unknown"],
  ];
  for (const [input, expected] of cases) {
    test(`${JSON.stringify(input)} → ${expected}`, () => {
      expect(genderToFhir(input)).toBe(expected as never);
      expect(patientToFhir({ ...base, gender: input }, ctx).gender).toBe(expected as never);
    });
  }

  test("reading back", () => {
    expect(genderFromFhir("male")).toBe("Male");
    expect(genderFromFhir("female")).toBe("Female");
    expect(genderFromFhir("other")).toBe("Other");
    expect(genderFromFhir("unknown")).toBeNull();
    expect(genderFromFhir(undefined)).toBeNull();
  });
});

describe("patientToFhir", () => {
  test("full fixture", () => {
    const p = patientToFhir(patientFull, ctx);
    expect(p).toEqual({
      resourceType: "Patient",
      id: patientFull.id,
      meta: { source: "https://emr.example.org", lastUpdated: "2026-12-10T08:15:00.000Z" },
      identifier: [
        {
          use: "usual",
          type: {
            coding: [
              {
                system: "http://terminology.hl7.org/CodeSystem/v2-0203",
                code: "MR",
                display: "Medical record number",
              },
            ],
          },
          system: "https://emr.example.org/ns/mrn",
          value: "000123",
        },
      ],
      name: [{ use: "official", family: "Haddad", given: ["Layla"] }],
      telecom: [
        { system: "phone", value: "+970 590000001" },
        { system: "email", value: "layla.haddad@example.com" },
      ],
      gender: "female",
      birthDate: "1990-05-15",
      address: [{ city: "Nablus", country: "Palestine - West Bank" }],
      communication: [
        { language: { coding: [{ system: "urn:ietf:bcp:47", code: "ar" }], text: "Arabic" } },
      ],
    });
  });

  test("a patient with every optional field empty", () => {
    const p = patientToFhir(patientEmpty, ctx);
    expect(p).toEqual({
      resourceType: "Patient",
      id: patientEmpty.id,
      meta: { source: "https://emr.example.org", lastUpdated: "2026-12-11T12:00:00.000Z" },
      gender: "unknown",
    });
    // Only an id at all still gives a valid resource.
    expect(patientToFhir({ id: base.id }, ctx)).toEqual({
      resourceType: "Patient",
      id: base.id,
      meta: { source: "https://emr.example.org" },
      gender: "unknown",
    });
  });

  test("blank strings count as empty", () => {
    const p = patientToFhir(
      { ...base, firstName: " ", lastName: "", email: "  ", city: "", language: " ", mrn: "" },
      ctx,
    );
    expect(p.name).toBeUndefined();
    expect(p.telecom).toBeUndefined();
    expect(p.address).toBeUndefined();
    expect(p.communication).toBeUndefined();
    expect(p.identifier).toBeUndefined();
  });

  test("an unrecognised language travels as text only", () => {
    const p = patientToFhir({ ...base, language: "Tamazight" }, ctx);
    expect(p.communication).toEqual([{ language: { text: "Tamazight" } }]);
  });

  test("only a last name, only a phone number", () => {
    const p = patientToFhir(
      { ...base, lastName: "Li", phone: { countryCode: "", phoneNumber: "0790000003" } },
      ctx,
    );
    expect(p.name).toEqual([{ use: "official", family: "Li" }]);
    expect(p.telecom).toEqual([{ system: "phone", value: "0790000003" }]);
  });

  test("no Telegram field ever appears in the serialized output", () => {
    const row = {
      ...patientFull,
      telegramChatId: "777000888",
      telegramAccessHash: "hash-value-for-test",
      telegramUsername: "someone_test",
    };
    const json = JSON.stringify(patientToFhir(row, ctx));
    expect(json.toLowerCase()).not.toContain("telegram");
    expect(json).not.toContain("777000888");
    expect(json).not.toContain("hash-value-for-test");
    expect(json).not.toContain("someone_test");
    expect(json).not.toContain(patientFull.telegramChatId);
    expect(json).not.toContain(patientFull.telegramAccessHash);

    // Nor anywhere in the dumped fixtures or the Bundle.
    const all = JSON.stringify(buildFixtureOutputs()).toLowerCase();
    expect(all).not.toContain("telegram");
    expect(all).not.toContain(patientFull.telegramChatId);
    expect(all).not.toContain(patientFull.telegramAccessHash);
  });

  test("Firstline-only and clinical fields stay out of Patient", () => {
    const json = JSON.stringify(patientToFhir(patientFull, ctx));
    expect(json).not.toContain(patientFull.diagnosis);
    expect(json).not.toContain(patientFull.status);
  });
});

describe("phone", () => {
  test("join and split", () => {
    expect(joinPhone({ countryCode: "+970", phoneNumber: "590000001" })).toBe("+970 590000001");
    expect(joinPhone({ countryCode: "970", phoneNumber: "590000001" })).toBe("+970 590000001");
    expect(joinPhone({ countryCode: "+970", phoneNumber: "" })).toBeUndefined();
    expect(joinPhone(null)).toBeUndefined();
    expect(splitPhone("+970 590000001")).toEqual({ countryCode: "+970", phoneNumber: "590000001" });
    expect(splitPhone("(555) 010-0000")).toEqual({
      countryCode: "",
      phoneNumber: "(555) 010-0000",
    });
  });
});

describe("patientFromFhir", () => {
  test("incoming fixture", () => {
    const { value, warnings } = patientFromFhir(incomingPatient as Patient, ctx);
    expect(warnings).toEqual([]);
    expect(value).toEqual({
      firstName: "Olena M.",
      lastName: "Kovalenko",
      dob: new Date("1978-11-02T00:00:00.000Z"),
      gender: "Female",
      phone: { countryCode: "+380", phoneNumber: "440000002" },
      email: "olena.k@example.com",
      city: "Lviv",
      country: "UA",
      language: "Ukrainian",
      mrn: null,
      identifiers: [
        { system: "http://terminology.hl7.org/CodeSystem/v2-0203", value: "1001", typeCode: "PT" },
      ],
      sourceId: incomingPatient.id,
      sourceUpdatedAt: new Date("2026-12-12T10:00:00.000Z"),
    });
  });

  test("round trip of our own export", () => {
    const fhir = patientToFhir(patientFull, ctx);
    const { value, warnings } = patientFromFhir(fhir, ctx);
    expect(warnings).toEqual([]);
    expect(value.firstName).toBe(patientFull.firstName);
    expect(value.lastName).toBe(patientFull.lastName);
    expect(value.gender).toBe("Female");
    expect(value.phone).toEqual(patientFull.phone);
    expect(value.email).toBe(patientFull.email);
    expect(value.city).toBe(patientFull.city);
    expect(value.country).toBe(patientFull.country);
    expect(value.language).toBe(patientFull.language);
    expect(value.mrn).toBe(patientFull.mrn);
    expect(value.identifiers).toEqual([]);
    expect(value.dob?.toISOString()).toBe("1990-05-15T00:00:00.000Z");
  });

  test("another server's record number is an identifier, not our mrn", () => {
    const fhir = patientToFhir(
      { ...base, mrn: "000777" },
      { serverUrl: "https://other.example.net" },
    );
    const { value } = patientFromFhir(fhir, ctx);
    expect(value.mrn).toBeNull();
    expect(value.identifiers).toEqual([
      { system: "https://other.example.net/ns/mrn", value: "000777", typeCode: "MR" },
    ]);
  });

  test("empty Patient, partial birth date, text-only name", () => {
    expect(patientFromFhir({ resourceType: "Patient" }).value).toMatchObject({
      firstName: null,
      lastName: null,
      dob: null,
      gender: null,
      phone: null,
      sourceId: null,
    });
    const partial = patientFromFhir({ resourceType: "Patient", birthDate: "1980" });
    expect(partial.value.dob).toBeNull();
    expect(partial.warnings).toEqual(["Date of birth has only year precision; left empty."]);
    const textOnly = patientFromFhir({ resourceType: "Patient", name: [{ text: "Sam Example" }] });
    expect(textOnly.value.firstName).toBe("Sam Example");
    expect(textOnly.warnings.length).toBe(1);
  });

  test("old names are skipped; official wins", () => {
    const { value } = patientFromFhir({
      resourceType: "Patient",
      name: [
        { use: "old", family: "Former", given: ["Ann"] },
        { use: "nickname", given: ["Annie"] },
        { use: "official", family: "Current", given: ["Ann"] },
      ],
    });
    expect(value.lastName).toBe("Current");
  });

  test("warnings never carry patient text", () => {
    const { warnings } = patientFromFhir({
      resourceType: "Patient",
      birthDate: "1980-02",
      name: [{ text: "Secret Person" }],
    });
    expect(warnings.join(" ")).not.toContain("Secret");
    expect(warnings.join(" ")).not.toContain("1980");
  });
});

describe("record number from the database", () => {
  test("a numeric mrn goes out padded to six digits", () => {
    const out = patientToFhir({ ...base, mrn: 42 }, ctx);
    expect(out.identifier?.[0]?.value).toBe("000042");
    expect(out.identifier?.[0]?.system).toBe("https://emr.example.org/ns/mrn");
  });
  test("no mrn, no identifier", () => {
    expect(patientToFhir({ ...base, mrn: null }, ctx).identifier).toBeUndefined();
  });
});
