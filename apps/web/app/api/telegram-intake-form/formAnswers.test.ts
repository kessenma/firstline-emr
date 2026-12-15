// apps/web/app/api/telegram-intake-form/formAnswers.test.ts
// The intake form routes are opened with a link and no sign-in. What they send
// back about the patient is only what the form shows: every `patient` in an
// answer goes through intakeFormPatientView (lib/intakeFormView.ts).
//
// A source-level test on purpose, like telegram-thread/callerChecks.test.ts:
// mocking the database modules would last for the whole test run.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const dir = import.meta.dir;

// `patient` as a key of an object literal, with or without a value.
const PATIENT_KEY = /^[ \t]*patient\b[ \t]*(?::[ \t]*([^\n]*?))?,?[ \t]*$/gm;
const THROUGH_THE_VIEW = /^intakeFormPatientView\([A-Za-z]+\)$/;

/** Answers in `source` that carry a patient some other way. */
export function unshapedPatientAnswers(source: string): string[] {
  const found: string[] = [];
  for (const match of source.matchAll(PATIENT_KEY)) {
    const value = (match[1] ?? "").replace(/,$/, "").trim();
    if (!THROUGH_THE_VIEW.test(value)) found.push(match[0].trim());
  }
  return found;
}

test("every answer of the form routes carries only the form's view of the patient", () => {
  const files = [...new Glob("**/route.ts").scanSync({ cwd: dir })].sort();
  expect(files).toEqual(["[token]/route.ts"]);
  for (const file of files) {
    const source = readFileSync(join(dir, file), "utf8");
    expect(unshapedPatientAnswers(source)).toEqual([]);
    // GET and POST each answer with one.
    expect(source.match(/patient: intakeFormPatientView\(/g)?.length).toBe(2);
  }
});

test("saving asks whether the form was already sent before it reads what was sent", () => {
  const source = readFileSync(join(dir, "[token]/route.ts"), "utf8");
  const post = source.slice(source.indexOf("export async function POST("));
  expect(post.length).toBeGreaterThan(1000);
  const asked = post.indexOf("intakeFormAlreadySent(");
  const bodyRead = post.indexOf("request.json()");
  const saved = post.indexOf("hasSubmittedInfo: true");
  expect(asked).toBeGreaterThan(0);
  expect(bodyRead).toBeGreaterThan(asked);
  expect(saved).toBeGreaterThan(asked);
  // Both facts the page looks at, and its own answer.
  const check = post.slice(asked, bodyRead);
  expect(check).toContain("tokenSubmitted: tokenData.submitted");
  expect(check).toContain("hasSubmittedInfo: patient.hasSubmittedInfo");
  expect(check).toContain("status: 409");
});

test("the rule tells the cases apart", () => {
  expect(unshapedPatientAnswers("return json({\n  patient,\n  tokenSubmitted,\n});")).toEqual([
    "patient,",
  ]);
  expect(unshapedPatientAnswers("return json({\n  patient: updatedPatient,\n});")).toEqual([
    "patient: updatedPatient,",
  ]);
  expect(unshapedPatientAnswers("return json({\n  patient: { ...patient },\n});")).toHaveLength(1);
  expect(
    unshapedPatientAnswers("return json({\n  patient: intakeFormPatientView(patient),\n});"),
  ).toEqual([]);
  // Reading the record is not an answer.
  expect(unshapedPatientAnswers("const patient = await getPatientById(patientId);")).toEqual([]);
});
