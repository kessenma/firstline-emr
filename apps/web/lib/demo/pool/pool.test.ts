// apps/web/lib/demo/pool/pool.test.ts
//
// Holds the demo patient pool (telehealth.json, surgical.json) to its promises: 100 + 100, every
// field lands on a real column or intake value, nothing that could be a real person's number,
// labels that name only what a demo visitor is offered, and the spread the README describes.
import { describe, expect, test } from "bun:test";
import { isFormTooThin, triageSpecialtyPatientBlock } from "@firstline/shared/medgemma";
import { narrowedFieldKeys } from "@firstline/shared/demo";
import { Countries } from "@firstline/shared/constants";
import { baselineAmbuEnum, patientGenderEnum, priorityEnum } from "@/db/schema/patients";
import {
  POOL_SPECIALTY_FIELD_KEYS,
  poolSpecialtyNames,
  poolTriageFields,
  SURGICAL_POOL,
  TELEHEALTH_POOL,
  type SurgicalPoolPatient,
  type TelehealthPoolPatient,
} from "./pool";

const tele = TELEHEALTH_POOL.patients;
const surg = SURGICAL_POOL.patients;
const all: Array<TelehealthPoolPatient | SurgicalPoolPatient> = [...tele, ...surg];

const BASE_KEYS = [
  "id", "firstName", "lastName", "sex", "age", "country", "city", "language", "phone", "isPatient",
  "patientRelation", "chiefComplaint", "chronicDiseases", "medications", "allergies", "noKnownAllergies",
  "weightKg", "labels",
];
const TELE_KEYS = [...BASE_KEYS, "region", "intake"].sort();
const SURG_KEYS = [...BASE_KEYS, "diagnosis", "icd10", "pastSurgicalHistory", "plannedOperation", "baselineAmbu"].sort();

const share = (n: number, of: number) => n / of;

describe("demo patient pool: shape", () => {
  test("100 telehealth and 100 surgical patients, ids in order and unique", () => {
    expect(tele.length).toBe(100);
    expect(surg.length).toBe(100);
    expect(tele.map((p) => p.id)).toEqual(Array.from({ length: 100 }, (_, i) => `th-${String(i + 1).padStart(3, "0")}`));
    expect(surg.map((p) => p.id)).toEqual(Array.from({ length: 100 }, (_, i) => `sx-${String(i + 1).padStart(3, "0")}`));
    expect(TELEHEALTH_POOL.pool).toBe("telehealth");
    expect(SURGICAL_POOL.pool).toBe("surgical");
    expect(TELEHEALTH_POOL.service).toBe("telehealth");
    expect(SURGICAL_POOL.service).toBe("surgical");
  });

  test("each patient has exactly the fields of its type (nothing unmapped slips in)", () => {
    for (const p of tele) expect(Object.keys(p).sort()).toEqual(TELE_KEYS);
    for (const p of surg) expect(Object.keys(p).sort()).toEqual(SURG_KEYS);
  });

  test("the files say they are synthetic", () => {
    for (const doc of [TELEHEALTH_POOL, SURGICAL_POOL]) {
      expect(doc.about).toContain("Synthetic");
      expect(doc.about).toContain("not dialable");
    }
  });
});

describe("demo patient pool: fields land on the schema", () => {
  test("sex, priority hint and walking aid are values of the patients enums", () => {
    for (const p of all) expect(patientGenderEnum.enumValues).toContain(p.sex);
    for (const p of surg) {
      expect(priorityEnum.enumValues).toContain(p.labels.priorityHint!);
      if (p.baselineAmbu !== null) expect(baselineAmbuEnum.enumValues).toContain(p.baselineAmbu);
    }
  });

  test("countries are names of the country list; columns fit their lengths", () => {
    const countries = Object.values(Countries) as string[];
    for (const p of all) {
      expect(countries).toContain(p.country);
      for (const v of [p.firstName, p.lastName, p.city, p.country]) expect(v.length).toBeLessThanOrEqual(255);
      expect(p.language.length).toBeLessThanOrEqual(100);
      expect(p.chiefComplaint.trim()).not.toBe("");
      expect(Number.isInteger(p.age)).toBe(true);
      expect(p.age).toBeGreaterThanOrEqual(0);
      expect(p.age).toBeLessThanOrEqual(85);
      expect(p.weightKg).toBeGreaterThan(2);
      expect(p.weightKg).toBeLessThan(160);
      expect(p.isPatient).toBe(p.patientRelation === null);
      // List rows hold at most 2000 characters each (validateCreateListItems).
      for (const t of [...p.chronicDiseases, ...p.medications, ...p.allergies]) expect(t.length).toBeLessThanOrEqual(2000);
      if (p.noKnownAllergies) expect(p.allergies).toEqual([]);
    }
  });
});

describe("demo patient pool: nothing real", () => {
  test("phone numbers are 000000 plus the case number, with the form's country codes", () => {
    for (const [i, p] of tele.entries()) {
      expect(p.phone.phoneNumber).toBe(`000000${String(i + 1).padStart(3, "0")}`);
      expect(["+970", "+972", "+20"]).toContain(p.phone.countryCode);
      if (p.country === "Egypt") expect(p.phone.countryCode).toBe("+20");
    }
    for (const [i, p] of surg.entries()) {
      expect(p.phone).toEqual({ countryCode: "+962", phoneNumber: `000000${String(i + 1).padStart(3, "0")}` });
    }
  });

  test("names are unique within the pool, and no address beyond a town or camp", () => {
    const names = all.map((p) => `${p.firstName} ${p.lastName}`);
    expect(new Set(names).size).toBe(names.length);
    for (const p of all) {
      expect(p.city).not.toMatch(/\d/);
      expect(p.chiefComplaint).not.toMatch(/(\+\d{3}|\b0\d{8,}\b|@)/);
    }
  });
});

describe("demo patient pool: labels", () => {
  test("the label lists are the names a demo visitor of that kind is offered today", () => {
    expect(TELEHEALTH_POOL.specialties).toEqual(poolSpecialtyNames("telehealth"));
    expect(SURGICAL_POOL.specialties).toEqual(poolSpecialtyNames("surgical"));
    const preset = narrowedFieldKeys("telehealth");
    expect([...(preset?.add ?? [])].sort()).toEqual([...POOL_SPECIALTY_FIELD_KEYS.telehealth].sort());
    expect(preset?.remove).toContain("orthopedics");
  });

  test("expected and acceptable specialties are on the pool's list, never repeated", () => {
    for (const [doc, ps] of [[TELEHEALTH_POOL, tele], [SURGICAL_POOL, surg]] as const) {
      for (const p of ps) {
        expect(doc.specialties).toContain(p.labels.expectedSpecialty);
        for (const a of p.labels.acceptableSpecialties) expect(doc.specialties).toContain(a);
        expect(p.labels.acceptableSpecialties).not.toContain(p.labels.expectedSpecialty);
        expect(new Set(p.labels.acceptableSpecialties).size).toBe(p.labels.acceptableSpecialties.length);
        expect(p.labels.rationale.trim()).not.toBe("");
      }
    }
  });

  test("every telehealth specialty Kyle named is someone's first choice; every orthopedic one too", () => {
    const firsts = new Set(tele.map((p) => p.labels.expectedSpecialty));
    for (const name of [
      "Family medicine", "Internal medicine", "Pediatrics", "Obstetrics and gynecology", "Dermatology",
      "Rheumatology", "Endocrinology and diabetes", "Cardiology", "Psychiatry", "Psychotherapy",
    ]) {
      expect(firsts.has(name)).toBe(true);
    }
    const surgFirsts = new Set(surg.map((p) => p.labels.expectedSpecialty));
    for (const name of SURGICAL_POOL.specialties) expect(surgFirsts.has(name)).toBe(true);
  });

  test("look-first labels carry their danger sign; 12-15 telehealth forms carry one", () => {
    for (const p of all) expect(p.labels.lookFirst).toBe(p.labels.dangerSign !== null);
    const flagged = tele.filter((p) => p.labels.lookFirst).length;
    expect(flagged).toBeGreaterThanOrEqual(12);
    expect(flagged).toBeLessThanOrEqual(15);
  });

  test("expectNeedsPerson agrees with the shipped too-thin rule", () => {
    for (const p of all) expect(isFormTooThin(poolTriageFields(p))).toBe(p.labels.expectNeedsPerson);
    expect(tele.filter((p) => p.labels.expectNeedsPerson).length).toBeGreaterThan(0);
  });
});

describe("demo patient pool: spread", () => {
  test("telehealth: sexes balanced, ages 0-85, about 10 in English, every area plus Egypt", () => {
    const women = tele.filter((p) => p.sex === "Female").length;
    expect(share(women, 100)).toBeGreaterThanOrEqual(0.4);
    expect(share(women, 100)).toBeLessThanOrEqual(0.6);
    expect(Math.min(...tele.map((p) => p.age))).toBe(0);
    expect(Math.max(...tele.map((p) => p.age))).toBe(85);
    const english = tele.filter((p) => p.language === "English").length;
    expect(english).toBeGreaterThanOrEqual(8);
    expect(english).toBeLessThanOrEqual(15);
    for (const p of tele) expect(p.language === "English").toBe(/^[\x00-\x7F]*$/.test(p.chiefComplaint));
    const regions = new Set(tele.map((p) => p.region));
    for (const r of ["North Gaza", "Gaza City", "Deir al-Balah", "Khan Younis", "Rafah", "Egypt"]) expect(regions.has(r as never)).toBe(true);
    for (const p of tele) expect(p.country).toBe(p.region === "Egypt" ? "Egypt" : "Palestine - Gaza");
  });

  test("surgical: both sexes, children and adults, some complaints in Arabic", () => {
    const women = surg.filter((p) => p.sex === "Female").length;
    expect(share(women, 100)).toBeGreaterThanOrEqual(0.35);
    expect(surg.filter((p) => p.age < 16).length).toBeGreaterThanOrEqual(15);
    expect(surg.filter((p) => /[\u0600-\u06FF]/.test(p.chiefComplaint)).length).toBeGreaterThanOrEqual(10);
  });
});

describe("poolTriageFields", () => {
  test("sends the complaint, lists, a referral's diagnosis, age and sex; never a name, phone or place", () => {
    for (const p of all) {
      const block = triageSpecialtyPatientBlock(poolTriageFields(p));
      expect(block).toContain(p.chiefComplaint.trim());
      for (const leak of [p.firstName, p.lastName, p.phone.phoneNumber]) expect(block).not.toContain(leak);
      // The town goes only where the patient typed it into the complaint themselves.
      if (!p.chiefComplaint.includes(p.city)) expect(block).not.toContain(p.city);
    }
  });

  test("lists become one line per row, no-known-allergies its old text", () => {
    const withLists = surg.find((p) => p.medications.length > 1)!;
    expect(poolTriageFields(withLists).currentMedicines).toBe(withLists.medications.join("\n"));
    const nka = surg.find((p) => p.noKnownAllergies)!;
    expect(poolTriageFields(nka).allergies).toBe("No allergies");
    const bare = tele.find((p) => p.labels.expectNeedsPerson)!;
    expect(poolTriageFields(bare)).toMatchObject({ chronicDiseases: null, currentMedicines: null, allergies: null, diagnosis: null });
  });
});
