// The demo's made-up telehealth clinicians (lib/demo/telehealthClinicians.ts): one per
// telehealth specialty, each a built-in name of a field the Telehealth preset puts in use, serving
// the country the sample intake writes from, with ids and addresses of their own per space that
// never read as a visitor's own account.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDemoVisitorEmail, narrowedFieldKeys } from "@firstline/shared/demo";
import { SAMPLE_INTAKE_COUNTRY } from "./sampleIntakeCases";
import { DEMO_DOMAIN, seedId } from "./seed";
import { newSpaceId } from "./spaces";
import {
  TELEHEALTH_CLINICIANS,
  TELEHEALTH_CLINICIAN_COUNTRIES,
  telehealthClinicianEmail,
  telehealthClinicianId,
} from "./telehealthClinicians";

const SPECIALTIES_SQL = readFileSync(join(import.meta.dir, "..", "..", "db", "migrations", "specialties.sql"), "utf8");

describe("the demo's telehealth clinicians", () => {
  test("one per telehealth specialty the demo shows, each a built-in name of a field telehealth puts in use", () => {
    const names = TELEHEALTH_CLINICIANS.map((c) => c.specialty);
    expect(names).toEqual([
      "Family medicine",
      "Internal medicine",
      "Cardiology",
      "Endocrinology and diabetes",
      "Pediatrics",
      "Psychotherapy",
      "Psychiatry",
    ]);
    const inUse = narrowedFieldKeys("telehealth")!.add;
    for (const name of names) {
      const row = new RegExp(`\\('(\\w+)', '\\w+', '${name}', \\d+\\)`).exec(SPECIALTIES_SQL);
      expect(`${name}: ${row ? inUse.includes(row[1]!) : "not built in"}`).toBe(`${name}: true`);
    }
    const keys = TELEHEALTH_CLINICIANS.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test("they serve the country the sample intake writes from, and the seeded patients' Jordan", () => {
    expect(TELEHEALTH_CLINICIAN_COUNTRIES).toEqual([SAMPLE_INTAKE_COUNTRY, "Jordan"]);
  });

  test("each space has its own ids and addresses, never a seeded account's, never a visitor's", () => {
    const [a, b] = [newSpaceId(), newSpaceId()];
    const inA = TELEHEALTH_CLINICIANS.map((c) => telehealthClinicianId(a, c.key));
    const inB = TELEHEALTH_CLINICIANS.map((c) => telehealthClinicianId(b, c.key));
    expect(new Set([...inA, ...inB]).size).toBe(inA.length * 2);
    // The same in the space every time (making them twice changes nothing).
    expect(TELEHEALTH_CLINICIANS.map((c) => telehealthClinicianId(a, c.key))).toEqual(inA);
    for (const c of TELEHEALTH_CLINICIANS) expect(inA).not.toContain(seedId("users", c.key));
    const emailA = telehealthClinicianEmail("samir", telehealthClinicianId(a, "samir"));
    const emailB = telehealthClinicianEmail("samir", telehealthClinicianId(b, "samir"));
    expect(emailA).not.toBe(emailB);
    expect(emailA.endsWith(`@${DEMO_DOMAIN}`)).toBe(true);
    // Clients hide accounts of the visitor domain as other visitors' own (isOtherDemoVisitor).
    expect(isDemoVisitorEmail(emailA)).toBe(false);
  });
});
