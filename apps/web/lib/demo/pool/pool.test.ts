// apps/web/lib/demo/pool/pool.test.ts
//
// Holds the demo patient pool (telehealth.json, surgical.json) to its promises: 100 + 100, each
// case in Arabic and English (and any language added later without a schema change), every
// field lands on a real column or intake value, nothing that could be a real person's number,
// labels that name only what a demo visitor is offered, and the spread the README describes.
import { describe, expect, test } from "bun:test";
import { triageSpecialtyPatientBlock } from "@firstline/shared/medgemma";
import { narrowedFieldKeys } from "@firstline/shared/demo";
import { Countries } from "@firstline/shared/constants";
import { baselineAmbuEnum, patientGenderEnum, priorityEnum } from "@/db/schema/patients";
import {
  checkPoolLanguages,
  POOL_LANGUAGE_NAMES,
  POOL_SPECIALTY_FIELD_KEYS,
  poolSpecialtyNames,
  poolTriageFields,
  SURGICAL_POOL,
  TELEHEALTH_POOL,
  type PoolFile,
  type PoolPatient,
} from "./pool";

const tele = TELEHEALTH_POOL.patients;
const surg = SURGICAL_POOL.patients;
const all: PoolPatient[] = [...tele, ...surg];
const docs = [TELEHEALTH_POOL, SURGICAL_POOL] as PoolFile[];

const BASE_KEYS = ["id", "firstWrittenIn", "sex", "age", "country", "phone", "isPatient", "patientRelation", "noKnownAllergies", "weightKg", "text", "labels"];
const TELE_KEYS = [...BASE_KEYS, "region", "intake"].sort();
const SURG_KEYS = [...BASE_KEYS, "icd10", "baselineAmbu"].sort();
const ARABIC = /[\u0600-\u06FF]/;

const share = (n: number, of: number) => n / of;

describe("demo patient pool: shape", () => {
  test("100 telehealth and 100 surgical patients, ids in order and unique", () => {
    expect(tele.length).toBe(100);
    expect(surg.length).toBe(100);
    expect(tele.map((p) => p.id)).toEqual(Array.from({ length: 100 }, (_, i) => `th-${String(i + 1).padStart(3, "0")}`));
    expect(surg.map((p) => p.id)).toEqual(Array.from({ length: 100 }, (_, i) => `sx-${String(i + 1).padStart(3, "0")}`));
    expect([TELEHEALTH_POOL.pool, TELEHEALTH_POOL.service]).toEqual(["telehealth", "telehealth"]);
    expect([SURGICAL_POOL.pool, SURGICAL_POOL.service]).toEqual(["surgical", "surgical"]);
  });

  test("each patient has exactly the language-neutral fields of its type", () => {
    for (const p of tele) expect(Object.keys(p).sort()).toEqual(TELE_KEYS);
    for (const p of surg) expect(Object.keys(p).sort()).toEqual(SURG_KEYS);
  });

  test("the files say they are synthetic", () => {
    for (const doc of docs) {
      expect(doc.about).toContain("Synthetic");
      expect(doc.about).toContain("not dialable");
    }
  });
});

describe("demo patient pool: languages", () => {
  test("both files are in Arabic and English, and every case passes the language rules", () => {
    for (const doc of docs) {
      expect([...doc.languages].sort()).toEqual(["ar", "en"]);
      expect(checkPoolLanguages(doc)).toEqual([]);
      for (const lang of doc.languages) expect(POOL_LANGUAGE_NAMES[lang]).toBeTruthy();
    }
  });

  test("Arabic text is in Arabic script and English text has none", () => {
    for (const p of all) {
      expect(p.text.ar.chiefComplaint).toMatch(ARABIC);
      expect(p.text.ar.firstName).toMatch(ARABIC);
      expect(p.text.en.chiefComplaint).not.toMatch(ARABIC);
      expect(p.text.en.firstName).not.toMatch(ARABIC);
      for (const t of [...p.text.en.chronicDiseases, ...p.text.en.medications, ...p.text.en.allergies]) expect(t).not.toMatch(ARABIC);
    }
  });

  test("a new language slots in with no schema change; a missing or short one is caught", () => {
    const clone = (doc: PoolFile): PoolFile => JSON.parse(JSON.stringify(doc));
    for (const doc of docs) {
      const withFr = clone(doc);
      withFr.languages.push("fr");
      for (const p of withFr.patients) p.text.fr = JSON.parse(JSON.stringify(p.text.en));
      expect(checkPoolLanguages(withFr)).toEqual([]);
      expect(poolTriageFields(withFr.patients[0], "fr").complaint).toBe(doc.patients[0].text.en.chiefComplaint);

      const missing = clone(doc);
      delete missing.patients[3].text.en;
      expect(checkPoolLanguages(missing)).toEqual([`${doc.patients[3].id}: text in [ar] but the file lists [ar,en]`]);

      const shortList = clone(doc);
      const p = shortList.patients.find((x) => x.text.en.medications.length > 0)!;
      p.text.en.medications = [];
      expect(checkPoolLanguages(shortList).join("\n")).toContain(`${p.id}.en.medications`);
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
      expect(Number.isInteger(p.age)).toBe(true);
      expect(p.age).toBeGreaterThanOrEqual(0);
      expect(p.age).toBeLessThanOrEqual(85);
      expect(p.weightKg).toBeGreaterThan(2);
      expect(p.weightKg).toBeLessThan(160);
      expect(p.isPatient).toBe(p.patientRelation === null);
      for (const t of Object.values(p.text)) {
        for (const v of [t.firstName, t.lastName, t.city]) expect(v.length).toBeLessThanOrEqual(255);
        // List rows hold at most 2000 characters each (validateCreateListItems).
        for (const row of [...t.chronicDiseases, ...t.medications, ...t.allergies]) expect(row.length).toBeLessThanOrEqual(2000);
        if (p.noKnownAllergies) expect(t.allergies).toEqual([]);
      }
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

  test("names are unique within the pool in each language, and no address beyond a town or camp", () => {
    for (const lang of ["ar", "en"]) {
      const names = all.map((p) => `${p.text[lang].firstName} ${p.text[lang].lastName}`);
      expect(new Set(names).size).toBe(names.length);
    }
    for (const p of all) {
      for (const t of Object.values(p.text)) {
        expect(t.city).not.toMatch(/\d/);
        expect(t.chiefComplaint).not.toMatch(/(\+\d{3}|\b0\d{8,}\b|@)/);
      }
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
    for (const doc of docs) {
      for (const p of doc.patients) {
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
    expect(tele.filter((p) => p.labels.expectNeedsPerson).length).toBeGreaterThan(0);
  });
});

describe("demo patient pool: spread", () => {
  test("telehealth: sexes balanced, ages 0-85, about 10 first written in English, every area plus Egypt", () => {
    const women = tele.filter((p) => p.sex === "Female").length;
    expect(share(women, 100)).toBeGreaterThanOrEqual(0.4);
    expect(share(women, 100)).toBeLessThanOrEqual(0.6);
    expect(Math.min(...tele.map((p) => p.age))).toBe(0);
    expect(Math.max(...tele.map((p) => p.age))).toBe(85);
    const english = tele.filter((p) => p.firstWrittenIn === "en").length;
    expect(english).toBeGreaterThanOrEqual(8);
    expect(english).toBeLessThanOrEqual(15);
    const regions = new Set(tele.map((p) => p.region));
    for (const r of ["North Gaza", "Gaza City", "Deir al-Balah", "Khan Younis", "Rafah", "Egypt"]) expect(regions.has(r as never)).toBe(true);
    for (const p of tele) expect(p.country).toBe(p.region === "Egypt" ? "Egypt" : "Palestine - Gaza");
  });

  test("surgical: both sexes, children and adults, some first written in Arabic", () => {
    const women = surg.filter((p) => p.sex === "Female").length;
    expect(share(women, 100)).toBeGreaterThanOrEqual(0.35);
    expect(surg.filter((p) => p.age < 16).length).toBeGreaterThanOrEqual(15);
    expect(surg.filter((p) => p.firstWrittenIn === "ar").length).toBeGreaterThanOrEqual(10);
  });
});

describe("poolTriageFields", () => {
  test("sends the complaint, lists, a referral's diagnosis, age and sex; never a name or phone", () => {
    for (const p of all) {
      for (const lang of ["ar", "en"]) {
        const t = p.text[lang];
        const block = triageSpecialtyPatientBlock(poolTriageFields(p, lang));
        expect(block).toContain(t.chiefComplaint.trim());
        for (const leak of [t.firstName, t.lastName, p.phone.phoneNumber]) expect(block).not.toContain(leak);
        // The town goes only where the patient typed it into the complaint themselves.
        if (!t.chiefComplaint.includes(t.city)) expect(block).not.toContain(t.city);
      }
    }
  });

  test("lists become one line per row, no-known-allergies its old text, unknown language refused", () => {
    const withLists = surg.find((p) => p.text.en.medications.length > 1)!;
    expect(poolTriageFields(withLists, "ar").currentMedicines).toBe(withLists.text.ar.medications.join("\n"));
    const nka = surg.find((p) => p.noKnownAllergies)!;
    expect(poolTriageFields(nka, "en").allergies).toBe("No allergies");
    const bare = tele.find((p) => p.labels.expectNeedsPerson)!;
    expect(poolTriageFields(bare, "ar")).toMatchObject({ chronicDiseases: null, currentMedicines: null, allergies: null, diagnosis: null });
    expect(() => poolTriageFields(bare, "xx")).toThrow();
  });
});
