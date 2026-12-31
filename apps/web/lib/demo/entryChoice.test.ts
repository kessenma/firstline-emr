// apps/web/lib/demo/entryChoice.test.ts
//
// What a visitor may ask for when entering the demo: the three shapes of a request, and that
// everything else is refused (docs/features/demo-mode-contract.md, section 2). No database.
import { describe, expect, test } from "bun:test";
import { DoctorSpecialties } from "@firstline/shared/constants";
import {
  DEMO_BODY_MAX_BYTES,
  DEMO_BODY_NOT_JSON,
  DEMO_BODY_REFUSED,
  DEMO_CHOICE_FIELDS,
  DEMO_CHOICE_REFUSED,
  DEMO_ROLE_REFUSED,
  choiceFieldsFromForm,
  readDemoBody,
  readDemoChoice,
  roleAloneChoice,
} from "./entryChoice";
import { DEMO_KINDS } from "./info";
import { seedId } from "./seed";
import { CLINICIAN } from "@firstline/shared/user";

const SPINE = "Spine";
const chosen = (fields: Parameters<typeof readDemoChoice>[0]) => {
  const read = readDemoChoice(fields);
  return read.ok ? read.choice : read.error;
};

describe("a role alone means what it has always meant", () => {
  test("admin (also when no role is sent): the triage account's copy, with admin rights, nothing else set", () => {
    const admin = { resume: false, role: "admin", adminRights: true, accountType: null, specialty: null };
    expect(chosen({})).toEqual(admin);
    expect(chosen({ role: "admin" })).toEqual(admin);
    expect(chosen({ role: null })).toEqual(admin);
    expect(chosen({ role: "" })).toEqual(admin);
    expect(chosen({ role: "admin", resume: false })).toEqual(admin);
    expect(roleAloneChoice("admin")).toEqual(admin);
  });

  test("doctor: the clinician's copy, without admin rights, nothing else set", () => {
    expect(chosen({ role: "doctor" })).toEqual({
      resume: false,
      role: "doctor",
      adminRights: false,
      accountType: null,
      specialty: null,
    });
  });

  test("any other word alone is refused in the words used before", () => {
    for (const role of ["triage", "anesthesia", "mental", CLINICIAN, "nurse", 1, true, ["doctor"], { role: "admin" }]) {
      expect(chosen({ role })).toBe(DEMO_ROLE_REFUSED);
    }
  });
});

describe("the entry's choices", () => {
  test("triage, with or without admin rights", () => {
    expect(chosen({ role: "triage", adminRights: true })).toEqual({
      resume: false,
      role: "triage",
      adminRights: true,
      accountType: "Triage",
      specialty: null,
    });
    expect(chosen({ role: "triage", adminRights: false })).toEqual({
      resume: false,
      role: "triage",
      adminRights: false,
      accountType: "Triage",
      specialty: null,
    });
  });

  test("a clinician in orthopedics: one of the eight names, with or without admin rights", () => {
    for (const specialty of DoctorSpecialties) {
      for (const adminRights of [true, false]) {
        expect(chosen({ role: "doctor", adminRights, specialty })).toEqual({
          resume: false,
          role: "doctor",
          adminRights,
          accountType: CLINICIAN,
          specialty,
        });
      }
    }
  });

  test("a clinician who answered Telehealth: one of the Medicine names; the orthopedic ones are refused", () => {
    const medicine = DEMO_KINDS.find((k) => k.role === "doctor")!.forSetup!.telehealth!;
    expect(medicine.field).toBe("Medicine");
    expect(medicine.specialties).toContain("Family medicine");
    for (const specialty of medicine.specialties) {
      expect(chosen({ role: "doctor", adminRights: false, specialty, setup: "telehealth" })).toEqual({
        resume: false,
        role: "doctor",
        adminRights: false,
        accountType: CLINICIAN,
        specialty,
        setup: "telehealth",
      });
      // Not without that answer, nor with the surgical one: those offer the orthopedic names.
      expect(chosen({ role: "doctor", adminRights: false, specialty })).toBe(DEMO_CHOICE_REFUSED);
      expect(chosen({ role: "doctor", adminRights: false, specialty, setup: "surgical" })).toBe(DEMO_CHOICE_REFUSED);
    }
    for (const specialty of DoctorSpecialties) {
      expect(chosen({ role: "doctor", adminRights: true, specialty, setup: "telehealth" })).toBe(DEMO_CHOICE_REFUSED);
      expect(chosen({ role: "doctor", adminRights: true, specialty, setup: "surgical" })).toMatchObject({ specialty, setup: "surgical" });
    }
    // Triage takes no specialty after either answer.
    expect(chosen({ role: "triage", adminRights: true, setup: "telehealth" })).toMatchObject({ role: "triage", specialty: null });
    expect(chosen({ role: "triage", adminRights: true, specialty: "Family medicine", setup: "telehealth" })).toBe(DEMO_CHOICE_REFUSED);
  });

  test("resume: the choices are not read", () => {
    expect(chosen({ resume: true })).toEqual({ resume: true });
    expect(chosen({ resume: true, role: "no-such-role", adminRights: "x", specialty: 7 })).toEqual({ resume: true });
  });

  test("every other shape is refused", () => {
    const refused: Array<Parameters<typeof readDemoChoice>[0]> = [
      // Admin rights must be said, as true or false.
      { role: "doctor", specialty: SPINE },
      { role: "triage", adminRights: "true" },
      { role: "triage", adminRights: 1 },
      { role: "triage", adminRights: null },
      { role: "triage", adminRights: "yes" },
      // The kind must be one the server offers; `admin` is not a kind.
      { adminRights: true },
      { role: "admin", adminRights: true },
      { role: "admin", adminRights: false },
      { role: "mental", adminRights: false },
      // Anesthesia needs surgery: not offered after "Telehealth", and it takes no specialty.
      { role: "anesthesia", adminRights: true, setup: "telehealth" },
      { role: "anesthesia", adminRights: true, specialty: "Anesthesia" },
      { role: "Triage", adminRights: true },
      { role: CLINICIAN, adminRights: true, specialty: SPINE },
      { role: ["triage"], adminRights: true },
      { role: 1, adminRights: true },
      // A specialty: required for a kind that has names, one of its names, and only there.
      { role: "doctor", adminRights: true },
      { role: "doctor", adminRights: true, specialty: "" },
      { role: "doctor", adminRights: true, specialty: "spine" },
      { role: "doctor", adminRights: true, specialty: " Spine" },
      { role: "doctor", adminRights: true, specialty: "Anesthesia" },
      { role: "doctor", adminRights: true, specialty: "Cardiology" },
      { role: "doctor", adminRights: true, specialty: [SPINE] },
      { role: "doctor", adminRights: true, specialty: [SPINE, "Foot & Ankle"] },
      { role: "doctor", adminRights: true, specialty: 3 },
      { role: "doctor", adminRights: true, specialty: null },
      { role: "triage", adminRights: true, specialty: SPINE },
      { role: "triage", adminRights: true, specialty: null },
      { role: "triage", adminRights: false, specialty: "" },
      // Resume is true or false.
      { resume: "true" },
      { resume: 1 },
      { resume: null },
      { role: "admin", resume: "yes" },
    ];
    for (const fields of refused) {
      expect(`${JSON.stringify(fields)}: ${JSON.stringify(chosen(fields))}`).toBe(
        `${JSON.stringify(fields)}: ${JSON.stringify(DEMO_CHOICE_REFUSED)}`,
      );
    }
  });

  test("nothing in a request is an account: ids, e-mails and names are refused everywhere", () => {
    const sara = seedId("users", "sara");
    for (const value of [sara, "sara@demo.firstline.local", "sara", "reviewer", "__proto__", "constructor"]) {
      expect(chosen({ role: value })).toBe(DEMO_ROLE_REFUSED);
      expect(chosen({ role: value, adminRights: true })).toBe(DEMO_CHOICE_REFUSED);
      expect(chosen({ role: "doctor", adminRights: true, specialty: value })).toBe(DEMO_CHOICE_REFUSED);
    }
  });

  test("a kind's specialties are the server's list, and no kind takes admin rights from its word", () => {
    expect(DEMO_KINDS.find((kind) => kind.role === "doctor")?.specialties).toEqual([...DoctorSpecialties]);
    expect(DEMO_KINDS.find((kind) => kind.role === "triage")?.specialties).toBeUndefined();
    expect(DEMO_KINDS.map((kind) => kind.role)).not.toContain("admin");
  });
});

describe("the web's sign-in form sends strings", () => {
  test("true and false are read; an empty value is absent", () => {
    expect(choiceFieldsFromForm({ role: "triage", adminRights: "true", specialty: "", resume: "" })).toEqual({
      role: "triage",
      adminRights: true,
      specialty: undefined,
      resume: undefined,
    });
    expect(chosen(choiceFieldsFromForm({ role: "doctor", adminRights: "false", specialty: SPINE }))).toEqual({
      resume: false,
      role: "doctor",
      adminRights: false,
      accountType: CLINICIAN,
      specialty: SPINE,
    });
    expect(chosen(choiceFieldsFromForm({ resume: "true" }))).toEqual({ resume: true });
    // Today's card: the role and nothing else, next to what the sign-in itself sends.
    expect(chosen(choiceFieldsFromForm({ role: "doctor", csrfToken: "x", callbackUrl: "/", json: "true" }))).toEqual(
      roleAloneChoice("doctor"),
    );
    expect(chosen(choiceFieldsFromForm({ csrfToken: "x" }))).toEqual(roleAloneChoice("admin"));
    expect(chosen(choiceFieldsFromForm(undefined))).toEqual(roleAloneChoice("admin"));
  });

  test("any other value is refused, never guessed", () => {
    for (const form of [
      { role: "triage", adminRights: "yes" },
      { role: "triage", adminRights: "TRUE" },
      { role: "triage", adminRights: "1" },
      { resume: "1" },
      { resume: "on" },
      { role: "triage", adminRights: "true", specialty: SPINE },
    ]) {
      expect(`${JSON.stringify(form)}: ${chosen(choiceFieldsFromForm(form))}`).toBe(
        `${JSON.stringify(form)}: ${DEMO_CHOICE_REFUSED}`,
      );
    }
  });

  test("only the four fields are read", () => {
    const fields = choiceFieldsFromForm({ role: "admin", userId: "x", email: "a@b.c", accountType: CLINICIAN });
    expect(Object.keys(fields).sort()).toEqual([...DEMO_CHOICE_FIELDS].sort());
  });
});

describe("a JSON body", () => {
  const ALLOWED = [...DEMO_CHOICE_FIELDS, "visitor"];
  const read = (text: string) => readDemoBody(text, ALLOWED);

  test("nothing, or an object with fields from the list", () => {
    expect(read("")).toEqual({ ok: true, body: {} });
    expect(read("  \n")).toEqual({ ok: true, body: {} });
    expect(read("{}")).toEqual({ ok: true, body: {} });
    expect(read('{"role":"doctor","visitor":"abc"}')).toEqual({
      ok: true,
      body: { role: "doctor", visitor: "abc" },
    });
  });

  test("not JSON, not an object, or a field that is not on the list: refused", () => {
    expect(read("{oops")).toEqual({ ok: false, error: DEMO_BODY_NOT_JSON });
    for (const text of ["null", "[]", '["doctor"]', '"doctor"', "7", "true"]) {
      expect(read(text)).toEqual({ ok: false, error: DEMO_BODY_REFUSED });
    }
    for (const extra of ["userId", "id", "email", "accountType", "isAdmin", "admin", "doctorSpecialty", "__proto__", "Role"]) {
      const text = `{"role":"admin","${extra}":"x"}`;
      expect(`${extra}: ${JSON.stringify(read(text))}`).toBe(
        `${extra}: ${JSON.stringify({ ok: false, error: DEMO_BODY_REFUSED })}`,
      );
    }
  });

  test("a body over the limit is refused before it is parsed", () => {
    const fits = JSON.stringify({ role: "admin", visitor: "a".repeat(64) });
    expect(read(fits).ok).toBe(true);
    const long = JSON.stringify({ role: "admin", visitor: "a".repeat(DEMO_BODY_MAX_BYTES) });
    expect(read(long)).toEqual({ ok: false, error: DEMO_BODY_REFUSED });
    // Counted in bytes, not characters.
    expect(read(`{"role":"${"é".repeat(DEMO_BODY_MAX_BYTES / 2)}"}`).ok).toBe(false);
    expect(read(" ".repeat(DEMO_BODY_MAX_BYTES + 1))).toEqual({ ok: false, error: DEMO_BODY_REFUSED });
  });
});
