// apps/web/lib/medgemma/triageSpecialty.ts
//
// The triage specialty suggestion on the server (docs/features/medgemma/triage-specialty.md,
// with the telehealth decisions MGT1-MGT10): which patients a batch takes, the fields sent (never
// a name, contact or record number), the call, the record of each answer, and what a person's
// pick makes of a waiting suggestion. The prompt and the answer's shape live in
// @firstline/shared/medgemma (triageSpecialty.ts).
import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import {
  hasSomethingToRead,
  isFormTooThin,
  isUnsure,
  outcomeOfPick,
  readTriageSpecialtyAnswer,
  triageSpecialtyPatientBlock,
  triageSpecialtySchema,
  triageSpecialtySystemPrompt,
  TRIAGE_SPECIALTY_MAX_TOKENS,
  type TriageService,
  type TriageSpecialtyFields,
  type TriageSpecialtySuggestionView,
} from "@firstline/shared/medgemma";
import { isTelehealthSet } from "@firstline/shared/patient";
import { offeredSpecialtyNames } from "@firstline/shared/org";
import { db } from "@/db";
import { medgemmaSuggestions, patients, type MedgemmaSuggestionRow } from "@/db/schema";
import { readSpecialtyFieldsInUse } from "@/lib/specialties/offered";
import { patientSpecialtyNames } from "@/lib/specialties/read";
import { patientStatusSet } from "@/lib/patient/statusSet";
import { chat, MedGemmaError } from "./client";
import type { MedGemmaConnection } from "./config";

export const TRIAGE_REQUEST = "triage_specialty";
/** A batch takes at most this many patients (R4). */
export const TRIAGE_BATCH_MAX = 50;
/** Patients that are done: no suggestion is made for them. */
const DONE_STATUSES = ["Post-Op / Discharged", "Closed"] as const;
/** A no-answer is tried once more in the next batch, then left (triage-specialty.md). */
const NO_ANSWER_TRIES = 2;

/** The organization's specialties a patient may get, in the catalogue's order (org-modules D7). */
export async function triageSpecialtyList(): Promise<string[]> {
  return offeredSpecialtyNames({ specialtyFields: await readSpecialtyFieldsInUse() }, "patients");
}

/** Who the prompt says it helps: the spike's telehealth wording, or a surgical service. */
export async function triageService(): Promise<TriageService> {
  return isTelehealthSet(await patientStatusSet()) ? "telehealth" : "surgical";
}

const patientColumns = {
  id: patients.id,
  chiefComplaint: patients.chiefComplaint,
  diagnosis: patients.diagnosis,
  diagnosisCat: patients.diagnosisCat,
  icd10: patients.icd10,
  dob: patients.dob,
  gender: patients.gender,
  pmhx: patients.pmhx,
  currentMeds: patients.currentMeds,
  allergies: patients.allergies,
  dashboardNotes: patients.dashboardNotes,
  status: patients.status,
  createdAt: patients.createdAt,
  specialtyNames: patientSpecialtyNames(),
};
export type TriagePatientRow = {
  id: string;
  chiefComplaint: string | null;
  diagnosis: string | null;
  diagnosisCat: string | null;
  icd10: string | null;
  dob: Date | null;
  gender: string | null;
  pmhx: string | null;
  currentMeds: string | null;
  allergies: string | null;
  dashboardNotes: string | null;
  status: string | null;
  createdAt: Date;
  specialtyNames: string[] | null;
};

/** Whole years between a date of birth and now, or null. */
export function ageInYears(dob: Date | null, now: Date = new Date()): number | null {
  if (!dob || Number.isNaN(dob.getTime()) || dob.getTime() > now.getTime()) return null;
  let years = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) years -= 1;
  return Math.max(0, years);
}

/** The listed fields of one patient (D6): nothing else is read into a prompt. */
export function fieldsOf(p: TriagePatientRow, now: Date = new Date()): TriageSpecialtyFields {
  return {
    complaint: p.chiefComplaint,
    diagnosis: p.diagnosis,
    diagnosisCategory: p.diagnosisCat,
    icd10: p.icd10,
    ageYears: ageInYears(p.dob, now),
    sex: p.gender,
    chronicDiseases: p.pmhx,
    currentMedicines: p.currentMeds,
    allergies: p.allergies,
    triageNote: p.dashboardNotes,
  };
}

/**
 * sha-256 of what would be sent and the list it would choose from: details that change (or a
 * changed list) give a new fingerprint, which hides the old suggestion. The text itself is never
 * stored.
 */
export function fingerprintOf(fields: TriageSpecialtyFields, list: readonly string[], service: TriageService): string {
  // Age moves on a birthday without anyone touching the chart: the fingerprint keeps the year
  // band it was made in only through the age itself, which is fine (one new suggestion a year).
  const canon = JSON.stringify({ v: 1, service, list, fields: triageSpecialtyPatientBlock(fields) });
  return createHash("sha256").update(canon).digest("hex");
}

export async function readTriagePatient(patientId: string): Promise<TriagePatientRow | null> {
  const [row] = await db.select(patientColumns).from(patients).where(eq(patients.id, patientId)).limit(1);
  return (row as TriagePatientRow | undefined) ?? null;
}

const noSpecialty = sql`coalesce(cardinality(${patientSpecialtyNames()}), 0) = 0`;
const somethingToRead = sql`(nullif(btrim(${patients.chiefComplaint}), '') is not null or nullif(btrim(${patients.diagnosis}), '') is not null)`;
const notDone = or(isNull(patients.status), notInArray(patients.status, [...DONE_STATUSES]));

/** The latest row of the record per patient for this request. */
async function latestRows(patientIds: readonly string[]): Promise<Map<string, MedgemmaSuggestionRow>> {
  const out = new Map<string, MedgemmaSuggestionRow>();
  if (patientIds.length === 0) return out;
  const rows = await db
    .selectDistinctOn([medgemmaSuggestions.patientId])
    .from(medgemmaSuggestions)
    .where(and(eq(medgemmaSuggestions.request, TRIAGE_REQUEST), inArray(medgemmaSuggestions.patientId, [...patientIds])))
    .orderBy(medgemmaSuggestions.patientId, desc(medgemmaSuggestions.madeAt));
  for (const r of rows) out.set(r.patientId, r);
  return out;
}

export interface BatchCandidate {
  patient: TriagePatientRow;
  fields: TriageSpecialtyFields;
  fingerprint: string;
  attempts: number;
}

/**
 * Who the next batch takes (R4): new patients with no specialty, not done, with a complaint or a
 * diagnosis, and no answer for their current details yet (a no-answer gets one more try).
 * Oldest first, at most `limit`.
 */
export async function batchCandidates(
  list: readonly string[],
  service: TriageService,
  limit = TRIAGE_BATCH_MAX,
  now: Date = new Date(),
): Promise<BatchCandidate[]> {
  const rows = (await db
    .select(patientColumns)
    .from(patients)
    .where(and(noSpecialty, notDone, somethingToRead))
    .orderBy(asc(patients.createdAt))
    .limit(1000)) as TriagePatientRow[];
  const latest = await latestRows(rows.map((r) => r.id));
  const out: BatchCandidate[] = [];
  for (const p of rows) {
    const fields = fieldsOf(p, now);
    if (!hasSomethingToRead(fields)) continue;
    const fingerprint = fingerprintOf(fields, list, service);
    const last = latest.get(p.id);
    let attempts = 1;
    if (last && last.fingerprint === fingerprint) {
      if (last.state !== "no_answer" || last.attempts >= NO_ANSWER_TRIES) continue;
      attempts = last.attempts + 1;
    }
    out.push({ patient: p, fields, fingerprint, attempts });
    if (out.length >= limit) break;
  }
  return out;
}

/** How many patients are waiting for a suggestion (the admin section's count). */
export async function countWaitingForSuggestion(): Promise<number> {
  const list = await triageSpecialtyList();
  const service = await triageService();
  return (await batchCandidates(list, service, 10_000)).length;
}

export interface SuggestOptions {
  conn: MedGemmaConnection;
  list: readonly string[];
  service: TriageService;
  runsOn: string;
  source: "batch" | "suggest_now";
  timeoutMs: number;
}

export type SuggestResult = { row: MedgemmaSuggestionRow; error: MedGemmaError | null };

/**
 * One patient: "needs a person" without a call when the form is too thin (MGT7), otherwise one
 * call with the list forced. The answer is written to the record; a waiting suggestion for the
 * patient's older details is marked ignored.
 */
export async function suggestFor(c: BatchCandidate, o: SuggestOptions): Promise<SuggestResult> {
  const base = {
    request: TRIAGE_REQUEST,
    patientId: c.patient.id,
    fingerprint: c.fingerprint,
    runsOn: o.runsOn,
    source: o.source,
    attempts: c.attempts,
  };
  if (isFormTooThin(c.fields)) {
    return { row: await record({ ...base, state: "needs_person", why: "too_thin", suggestions: [] }), error: null };
  }
  const t0 = Date.now();
  try {
    const a = await chat(o.conn, {
      system: triageSpecialtySystemPrompt(o.list, o.service),
      user: triageSpecialtyPatientBlock(c.fields),
      schema: triageSpecialtySchema(o.list),
      maxTokens: TRIAGE_SPECIALTY_MAX_TOKENS,
      timeoutMs: o.timeoutMs,
    });
    const answer = readTriageSpecialtyAnswer(a.content, o.list);
    const common = { ...base, model: a.model ?? o.conn.model, durationMs: a.ms };
    if (answer.state === "suggested") {
      return {
        row: await record({ ...common, state: "suggested", suggestions: answer.suggestions, reason: answer.reason, confidence: answer.confidence }),
        error: null,
      };
    }
    if (answer.state === "needs_person") {
      return { row: await record({ ...common, state: "needs_person", why: "not_sure", suggestions: [], confidence: answer.confidence }), error: null };
    }
    return { row: await record({ ...common, state: "no_answer", why: "empty", suggestions: [] }), error: null };
  } catch (error) {
    const e = error instanceof MedGemmaError ? error : new MedGemmaError("The request failed", "bad_answer");
    const row = await record({
      ...base,
      state: "no_answer",
      why: e.kind === "timeout" ? "timeout" : "error",
      suggestions: [],
      model: o.conn.model,
      durationMs: Date.now() - t0,
    });
    return { row, error: e };
  }
}

type NewRow = typeof medgemmaSuggestions.$inferInsert;

async function record(row: NewRow): Promise<MedgemmaSuggestionRow> {
  return db.transaction(async (tx) => {
    // A suggestion still waiting for older details: nobody acted on it.
    await tx
      .update(medgemmaSuggestions)
      .set({ outcome: "ignored", outcomeAt: new Date() })
      .where(
        and(
          eq(medgemmaSuggestions.request, TRIAGE_REQUEST),
          eq(medgemmaSuggestions.patientId, row.patientId),
          eq(medgemmaSuggestions.state, "suggested"),
          isNull(medgemmaSuggestions.outcome),
        ),
      );
    const [inserted] = await tx.insert(medgemmaSuggestions).values(row).returning();
    return inserted;
  });
}

/**
 * A person picked a specialty for the patient (PATCH /api/patient/[id]/triage): the waiting
 * suggestion is marked taken (the pick is one of its names) or changed (another name).
 * Returns the outcome written, or null when nothing was waiting.
 */
export async function recordTriagePick(patientId: string, picked: string, userId: string, now: Date = new Date()): Promise<"taken" | "changed" | null> {
  const [waiting] = await db
    .select()
    .from(medgemmaSuggestions)
    .where(
      and(
        eq(medgemmaSuggestions.request, TRIAGE_REQUEST),
        eq(medgemmaSuggestions.patientId, patientId),
        eq(medgemmaSuggestions.state, "suggested"),
        isNull(medgemmaSuggestions.outcome),
      ),
    )
    .orderBy(desc(medgemmaSuggestions.madeAt))
    .limit(1);
  if (!waiting) return null;
  const outcome = outcomeOfPick(waiting.suggestions ?? [], picked);
  await db
    .update(medgemmaSuggestions)
    .set({ outcome, outcomeSpecialty: picked.slice(0, 200), outcomeBy: userId, outcomeAt: now })
    .where(and(eq(medgemmaSuggestions.id, waiting.id), isNull(medgemmaSuggestions.outcome)));
  return outcome;
}

/** What the Specialty cell shows for one patient's current details. */
export function viewOf(patientId: string, current: string, last: MedgemmaSuggestionRow | undefined): TriageSpecialtySuggestionView {
  if (!last || last.fingerprint !== current) return { patientId, state: "none" };
  if (last.state === "suggested" && last.outcome === null) {
    return {
      patientId,
      state: "suggested",
      id: last.id,
      suggestions: last.suggestions ?? [],
      reason: last.reason ?? "",
      unsure: isUnsure(last.confidence),
      madeAt: last.madeAt.toISOString(),
    };
  }
  if (last.state === "needs_person") {
    return { patientId, state: "needs_person", id: last.id, why: last.why === "too_thin" ? "too_thin" : "not_sure", madeAt: last.madeAt.toISOString() };
  }
  return { patientId, state: "none" };
}

/** The cell's view for several patients at once (their current details). */
export async function viewsFor(patientIds: readonly string[], now: Date = new Date()): Promise<TriageSpecialtySuggestionView[]> {
  if (patientIds.length === 0) return [];
  const [list, service] = await Promise.all([triageSpecialtyList(), triageService()]);
  const rows = (await db.select(patientColumns).from(patients).where(inArray(patients.id, [...patientIds]))) as TriagePatientRow[];
  const latest = await latestRows(rows.map((r) => r.id));
  return rows.map((p) => viewOf(p.id, fingerprintOf(fieldsOf(p, now), list, service), latest.get(p.id)));
}
