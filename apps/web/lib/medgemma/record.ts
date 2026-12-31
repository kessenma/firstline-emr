// apps/web/lib/medgemma/record.ts
//
// Reading the record of suggestions (medgemma_suggestions, D8) for the admin section: counts by
// outcome and the latest rows. The prompt text is never stored, so it is never shown either.
import { desc, eq, sql } from "drizzle-orm";
import type { MedGemmaRecordCounts, MedGemmaRecordRow } from "@firstline/shared/medgemma";
import { db } from "@/db";
import { medgemmaSuggestions, patients, users } from "@/db/schema";

const UNSURE_BELOW = 90;

export async function readRecordCounts(request = "triage_specialty"): Promise<MedGemmaRecordCounts> {
  const [row] = await db
    .select({
      waiting: sql<number>`count(*) filter (where ${medgemmaSuggestions.state} = 'suggested' and ${medgemmaSuggestions.outcome} is null)::int`,
      taken: sql<number>`count(*) filter (where ${medgemmaSuggestions.outcome} = 'taken')::int`,
      changed: sql<number>`count(*) filter (where ${medgemmaSuggestions.outcome} = 'changed')::int`,
      ignored: sql<number>`count(*) filter (where ${medgemmaSuggestions.outcome} = 'ignored')::int`,
      needsPerson: sql<number>`count(*) filter (where ${medgemmaSuggestions.state} = 'needs_person')::int`,
      noAnswer: sql<number>`count(*) filter (where ${medgemmaSuggestions.state} = 'no_answer')::int`,
    })
    .from(medgemmaSuggestions)
    .where(eq(medgemmaSuggestions.request, request));
  return row ?? { waiting: 0, taken: 0, changed: 0, ignored: 0, needsPerson: 0, noAnswer: 0 };
}

export async function readRecentRecord(limit = 30, request = "triage_specialty"): Promise<MedGemmaRecordRow[]> {
  const rows = await db
    .select({
      id: medgemmaSuggestions.id,
      madeAt: medgemmaSuggestions.madeAt,
      mrn: patients.mrn,
      state: medgemmaSuggestions.state,
      why: medgemmaSuggestions.why,
      suggestions: medgemmaSuggestions.suggestions,
      confidence: medgemmaSuggestions.confidence,
      source: medgemmaSuggestions.source,
      outcome: medgemmaSuggestions.outcome,
      outcomeSpecialty: medgemmaSuggestions.outcomeSpecialty,
      outcomeFirst: users.firstName,
      outcomeLast: users.lastName,
      outcomeAt: medgemmaSuggestions.outcomeAt,
      model: medgemmaSuggestions.model,
    })
    .from(medgemmaSuggestions)
    .innerJoin(patients, eq(patients.id, medgemmaSuggestions.patientId))
    .leftJoin(users, eq(users.id, medgemmaSuggestions.outcomeBy))
    .where(eq(medgemmaSuggestions.request, request))
    .orderBy(desc(medgemmaSuggestions.madeAt))
    .limit(Math.min(Math.max(limit, 1), 100));
  return rows.map((r) => ({
    id: r.id,
    madeAt: r.madeAt.toISOString(),
    mrn: r.mrn ?? null,
    state: r.state as MedGemmaRecordRow["state"],
    why: r.why,
    suggestions: Array.isArray(r.suggestions) ? r.suggestions : [],
    unsure: r.state === "suggested" && (typeof r.confidence !== "number" || r.confidence < UNSURE_BELOW),
    source: r.source as MedGemmaRecordRow["source"],
    outcome: (r.outcome as MedGemmaRecordRow["outcome"]) ?? null,
    outcomeSpecialty: r.outcomeSpecialty,
    outcomeByName: r.outcomeFirst || r.outcomeLast ? `${r.outcomeFirst ?? ""} ${r.outcomeLast ?? ""}`.trim() : null,
    outcomeAt: r.outcomeAt ? r.outcomeAt.toISOString() : null,
    model: r.model,
  }));
}
