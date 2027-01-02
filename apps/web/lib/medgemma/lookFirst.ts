// apps/web/lib/medgemma/lookFirst.ts
//
// The "look first" flag on the server (docs/features/medgemma/telehealth.md, request (d); MGT2,
// MGT8): which patients a batch reads (not triaged yet: no specialty, no priority, not done, with
// a complaint or a diagnosis), the call with the danger-sign prompt, the record of each answer
// (medgemma_suggestions, request "look_first", no reason kept), and which patients carry the mark
// now. It never writes to the patient: no priority, no status. The prompt and the answer's shape
// live in @firstline/shared/medgemma (lookFirst.ts).
import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, notInArray, or, sql, type SQL } from "drizzle-orm";
import {
  hasSomethingToRead,
  LOOK_FIRST_MAX_TOKENS,
  LOOK_FIRST_REQUEST,
  lookFirstSchema,
  lookFirstSystemPrompt,
  readLookFirstAnswer,
  triageSpecialtyPatientBlock,
  type TriageSpecialtyFields,
} from "@firstline/shared/medgemma";
import { db } from "@/db";
import { medgemmaSuggestions, patients, type MedgemmaSuggestionRow } from "@/db/schema";
import { patientSpecialtyNames } from "@/lib/specialties/read";
import { chat, MedGemmaError } from "./client";
import type { MedGemmaConnection } from "./config";
import { fieldsOf, type TriagePatientRow } from "./triageSpecialty";

export { LOOK_FIRST_REQUEST };
/** A batch reads at most this many patients for the flag (R4). */
export const LOOK_FIRST_BATCH_MAX = 50;
/** Patients that are done: never flagged. */
const DONE_STATUSES = ["Post-Op / Discharged", "Closed"] as const;
/** A no-answer is tried once more in the next batch, then left. */
const NO_ANSWER_TRIES = 2;

const columns = {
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

/**
 * Not triaged yet (the only patients the flag is for): no specialty, no priority, not done, and
 * something to read. Once triage sets a priority or a specialty the mark has done its work.
 */
const notTriaged = and(
  sql`coalesce(cardinality(${patientSpecialtyNames()}), 0) = 0`,
  or(isNull(patients.priority), eq(patients.priority, "Not Selected")),
  or(isNull(patients.status), notInArray(patients.status, [...DONE_STATUSES])),
  sql`(nullif(btrim(${patients.chiefComplaint}), '') is not null or nullif(btrim(${patients.diagnosis}), '') is not null)`,
)!;

/** sha-256 of what is sent (the text itself is never stored): new details, a new answer. */
export function lookFirstFingerprint(fields: TriageSpecialtyFields): string {
  const canon = JSON.stringify({ v: 1, request: LOOK_FIRST_REQUEST, fields: triageSpecialtyPatientBlock(fields) });
  return createHash("sha256").update(canon).digest("hex");
}

/** The latest look-first row per patient. */
async function latestRows(patientIds: readonly string[]): Promise<Map<string, MedgemmaSuggestionRow>> {
  const out = new Map<string, MedgemmaSuggestionRow>();
  if (patientIds.length === 0) return out;
  const rows = await db
    .selectDistinctOn([medgemmaSuggestions.patientId])
    .from(medgemmaSuggestions)
    .where(and(eq(medgemmaSuggestions.request, LOOK_FIRST_REQUEST), inArray(medgemmaSuggestions.patientId, [...patientIds])))
    .orderBy(medgemmaSuggestions.patientId, desc(medgemmaSuggestions.madeAt));
  for (const r of rows) out.set(r.patientId, r);
  return out;
}

export interface LookFirstCandidate {
  patient: TriagePatientRow;
  fields: TriageSpecialtyFields;
  fingerprint: string;
  attempts: number;
}

/**
 * Who the next batch reads: patients not triaged yet with no answer for their current details
 * (a no-answer gets one more try). Oldest first, at most `limit`. `only` keeps it to those
 * patients (the demo's sample intake asks for its own patients at once).
 */
export async function lookFirstCandidates(
  limit = LOOK_FIRST_BATCH_MAX,
  now: Date = new Date(),
  only: readonly string[] | null = null,
): Promise<LookFirstCandidate[]> {
  if (only && only.length === 0) return [];
  const where: SQL = only ? and(notTriaged, inArray(patients.id, [...only]))! : notTriaged;
  const rows = (await db.select(columns).from(patients).where(where).orderBy(asc(patients.createdAt)).limit(1000)) as TriagePatientRow[];
  const latest = await latestRows(rows.map((r) => r.id));
  const out: LookFirstCandidate[] = [];
  for (const p of rows) {
    const fields = fieldsOf(p, now);
    if (!hasSomethingToRead(fields)) continue;
    const fingerprint = lookFirstFingerprint(fields);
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

export interface FlagOptions {
  conn: MedGemmaConnection;
  runsOn: string;
  source: "batch" | "suggest_now";
  timeoutMs: number;
}

/** One patient: one call, the answer written to the record. Nothing on the patient changes. */
export async function flagFor(c: LookFirstCandidate, o: FlagOptions): Promise<{ row: MedgemmaSuggestionRow; error: MedGemmaError | null }> {
  const base = {
    request: LOOK_FIRST_REQUEST,
    patientId: c.patient.id,
    fingerprint: c.fingerprint,
    runsOn: o.runsOn,
    source: o.source,
    attempts: c.attempts,
    suggestions: [] as string[],
  };
  const t0 = Date.now();
  try {
    const a = await chat(o.conn, {
      system: lookFirstSystemPrompt(),
      user: triageSpecialtyPatientBlock(c.fields),
      schema: lookFirstSchema(),
      maxTokens: LOOK_FIRST_MAX_TOKENS,
      timeoutMs: o.timeoutMs,
    });
    const answer = readLookFirstAnswer(a.content);
    const state = answer.state;
    const [row] = await db
      .insert(medgemmaSuggestions)
      .values({ ...base, state, why: state === "no_answer" ? "empty" : null, model: a.model ?? o.conn.model, durationMs: a.ms })
      .returning();
    return { row, error: null };
  } catch (error) {
    const e = error instanceof MedGemmaError ? error : new MedGemmaError("The request failed", "bad_answer");
    const [row] = await db
      .insert(medgemmaSuggestions)
      .values({
        ...base,
        state: "no_answer",
        why: e.kind === "timeout" ? "timeout" : "error",
        model: o.conn.model,
        durationMs: Date.now() - t0,
      })
      .returning();
    return { row, error: e };
  }
}

/**
 * The patients that carry the mark now, among those a person may list: flagged for their current
 * details and still not triaged. `visible` is the caller's list filter (the demo space rule);
 * at most `limit` ids, oldest first.
 */
export async function lookFirstPatientIds(visible: SQL, now: Date = new Date(), limit = 200): Promise<string[]> {
  const rows = (await db
    .select(columns)
    .from(patients)
    .where(
      and(
        notTriaged,
        visible,
        sql`exists (select 1 from ${medgemmaSuggestions} m where m.patient_id = ${patients.id} and m.request = ${LOOK_FIRST_REQUEST} and m.state = 'flagged')`,
      ),
    )
    .orderBy(asc(patients.createdAt))
    .limit(limit)) as TriagePatientRow[];
  const latest = await latestRows(rows.map((r) => r.id));
  return rows
    .filter((p) => {
      const last = latest.get(p.id);
      return Boolean(last && last.state === "flagged" && last.fingerprint === lookFirstFingerprint(fieldsOf(p, now)));
    })
    .map((p) => p.id);
}

/** For the admin section: patients flagged so far, and answers in all. */
export async function readLookFirstCounts(): Promise<{ flagged: number; answered: number }> {
  const [row] = await db
    .select({
      flagged: sql<number>`count(distinct ${medgemmaSuggestions.patientId}) filter (where ${medgemmaSuggestions.state} = 'flagged')::int`,
      answered: sql<number>`count(*) filter (where ${medgemmaSuggestions.state} in ('flagged', 'not_flagged'))::int`,
    })
    .from(medgemmaSuggestions)
    .where(eq(medgemmaSuggestions.request, LOOK_FIRST_REQUEST));
  return row ?? { flagged: 0, answered: 0 };
}
