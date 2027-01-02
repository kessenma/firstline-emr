// Consent in a machine-written language (docs/features/languages D7, Kyle's Q17) against a real
// database: the stored consent says whether it was given on a machine-written text no person
// checked. Runs only with FORMATS_TEST_DATABASE_URL pointing at a migrated, seeded scratch
// database (scripts/seed-demo.ts). It adds three consents to one seeded patient and removes
// them at the end.
//
//   FORMATS_TEST_DATABASE_URL=postgres://... bun test lib/org/consentDraftText.db.test.ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

const url = process.env.FORMATS_TEST_DATABASE_URL;

describe.skipIf(!url)("consent on a draft text (database)", () => {
  let pool: import("pg").Pool;
  let legal: typeof import("./legal");
  let patientId = "";

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    legal = await import("./legal");
    const { getPool } = await import("@/db/connection");
    pool = getPool();
    patientId = (await pool.query("select id from patients order by created_at limit 1")).rows[0].id;
    await pool.query("delete from patient_consents where patient_id = $1", [patientId]);
  });

  afterAll(async () => {
    await pool.query("delete from patient_consents where patient_id = $1", [patientId]);
  });

  test("the built-in agreement: Farsi is a draft text, English and Arabic are not", async () => {
    expect(await legal.consentDraftText({ versionId: null, language: "Farsi", checked: [] })).toBe(true);
    expect(await legal.consentDraftText({ versionId: null, language: "English", checked: [] })).toBe(false);
    expect(await legal.consentDraftText({ versionId: null, language: "Arabic", checked: [] })).toBe(false);
  });

  test("the shown document says so too", async () => {
    expect((await legal.getPublishedLegalDocument("patient_agreement", "Farsi")).draftText).toBe(true);
    expect((await legal.getPublishedLegalDocument("patient_agreement", "English")).draftText).toBeUndefined();
  });

  test("recorded and read back with the mark", async () => {
    for (const language of ["Farsi", "English", "Pashto"] as const) {
      await legal.recordPatientConsent(patientId, { versionId: null, language, checked: [] }, null);
    }
    const rows = (
      await pool.query("select language, draft_text from patient_consents where patient_id = $1 order by language", [patientId])
    ).rows;
    expect(rows).toEqual([
      { language: "English", draft_text: false },
      { language: "Farsi", draft_text: true },
      { language: "Pashto", draft_text: true },
    ]);
    const summary = await legal.getPatientConsents(patientId);
    expect(summary.filter((s) => s.draftText).map((s) => s.language).sort()).toEqual(["Farsi", "Pashto"]);
  });
});
