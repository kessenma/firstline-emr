// lib/anesthesia/listFacts.ts
// The theatre list's facts about running and recovering cases (docs/features/anesthesia/round-2:
// theatre list facts): for a case list the caller reads, each such case's facts, read from its
// record by listFacts (packages/shared/src/anesthesia/facts.ts).
//
// It gives nothing the caller could not read case by case:
//   - the list is My cases' own (lib/my-cases/cases.ts), with its rule for who reads a mission's
//     list and its demo space;
//   - each case is then asked the record's own read rule (mayOpen in ./http.ts, the check of
//     GET /api/anesthesia/cases/{caseId}). A case the caller may not open is left out, so its
//     row on the list stays as it is.
// A case let through is written to the record of chart access as a read of that chart, as that
// check writes any read of the record (once per person, chart and place within its repeat
// window). Nothing else is written. With the feature off nothing is read and no case is answered.
//
// Two things ride with a case's facts, for the same callers only:
//   - the lead label of the person charting, when they hold a lead's marker on the case's mission
//     (the words of packages/shared/src/my-cases/missionRoleLabels.ts). The marker rows are read
//     for that label and for nothing else: no case is answered or left out because of one;
//   - "Airway expected to be difficult", read from the stored tick of the assessment the case
//     reads, in the key facts line's words, and only when it was answered yes.
import { and, eq, inArray } from "drizzle-orm";
import {
  assessmentOfCase,
  carriesListFacts,
  chartWeightOf,
  listAirwayFact,
  listFacts,
  missionAnesthesiaDefaults,
  type CaseListFacts,
  type ListFactsResponse,
} from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { leadLabelOf, scopeKeyOf, type MarkerOfPerson } from "@firstline/shared/my-cases";
import { VITAL_SIGNS } from "@firstline/shared/visits";
import { db } from "@/db";
import { missionAnesthesiaSettings, missionRoles, patients } from "@/db/schema";
import { isBetaFeatureEnabled } from "@/lib/betaFeatures";
import type { UserSession } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { listCases, type ListQuery } from "@/lib/my-cases/cases";
import { listObservations } from "@/lib/visits/service";
import { mayOpen } from "./http";
import { getCase, getCaseRecord, listDrugs, listEntries, listTemplates } from "./service";

/** At most this many cases are answered in one go: far more than the theatres of one mission run at once. */
export const LIST_FACTS_MAX = 40;

/** The weight on the chart, as the chart's Anesthesia section reads it. */
async function chartWeightKg(patientId: string): Promise<number | null> {
  const [typed] = await db
    .select({ value: patients.weightValue, unit: patients.weightUnit })
    .from(patients)
    .where(eq(patients.id, patientId))
    .limit(1);
  const observations = await listObservations(db, patientId, {});
  return (
    chartWeightOf(
      typed ?? null,
      observations.filter((o) => o.code === VITAL_SIGNS.weight.code),
    )?.kg ?? null
  );
}

/** Whether each mission's Anesthesia settings show the last round on the list (no row: the default). */
async function lastRoundSettings(missionIds: ReadonlyArray<string | null>, session: UserSession): Promise<(missionId: string | null) => boolean> {
  const keys = [...new Set(missionIds.map((id) => scopeKeyOf(id)))];
  const rows = keys.length
    ? await db
        .select({ scopeKey: missionAnesthesiaSettings.scopeKey, listLastRound: missionAnesthesiaSettings.listLastRound })
        .from(missionAnesthesiaSettings)
        .where(and(inArray(missionAnesthesiaSettings.scopeKey, keys), demoSpaceFilter(missionAnesthesiaSettings.demoSpace, session)))
    : [];
  const stored = new Map(rows.map((r) => [r.scopeKey, r.listLastRound]));
  const fallback = missionAnesthesiaDefaults().listLastRound;
  return (missionId) => stored.get(scopeKeyOf(missionId)) ?? fallback;
}

/**
 * Each mission's marker rows, in the caller's demo space: read for the label after a name
 * (leadLabelOf), never for a decision.
 */
async function markersOf(missionIds: ReadonlyArray<string | null>, session: UserSession): Promise<(missionId: string | null) => MarkerOfPerson[]> {
  const keys = [...new Set(missionIds.map((id) => scopeKeyOf(id)))];
  const rows = keys.length
    ? await db
        .select({ scopeKey: missionRoles.scopeKey, userId: missionRoles.userId, role: missionRoles.role })
        .from(missionRoles)
        .where(and(inArray(missionRoles.scopeKey, keys), demoSpaceFilter(missionRoles.demoSpace, session)))
    : [];
  return (missionId) => rows.filter((r) => r.scopeKey === scopeKeyOf(missionId));
}

export async function caseListFacts(q: ListQuery, session: UserSession, request: Request, nowMs: number = Date.now()): Promise<ListFactsResponse> {
  const readAt = new Date(nowMs).toISOString();
  if (!(await isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE))) return { readAt, cases: [] };

  // The same list, by the same rule, as GET /api/my-cases/cases: a mission the caller may not
  // read answers "Mission Not Found" here too.
  const list = await listCases(q, session);
  const wanted = list.cases.filter(carriesListFacts).slice(0, LIST_FACTS_MAX);
  if (wanted.length === 0) return { readAt, cases: [] };

  const [templates, drugs, lastRoundOn, markers] = await Promise.all([
    listTemplates(db),
    listDrugs(db),
    lastRoundSettings(wanted.map((c) => c.missionId), session),
    markersOf(wanted.map((c) => c.missionId), session),
  ]);

  const cases: CaseListFacts[] = [];
  for (const item of wanted) {
    const c = await getCase(db, item.id);
    if (!c || !(await mayOpen(session, c.patientId, request, c))) continue;
    const record = await getCaseRecord(db, c.id);
    if (!record) continue;
    const [patientAssessments, weightKg] = await Promise.all([
      listEntries(db, "anesthesia_assessments", { patientId: c.patientId }),
      chartWeightKg(c.patientId),
    ]);
    const facts = listFacts({ response: record, templates, drugs, patientAssessments, weightKg, nowMs });
    const lastRoundShown = lastRoundOn(c.missionId);
    cases.push({
      caseId: c.id,
      caseStartedAt: c.startedAt ? c.startedAt.toISOString() : null,
      lastRoundShown,
      facts: lastRoundShown ? facts : { ...facts, lastRound: null },
      chartingLead: leadLabelOf(markers(c.missionId), c.chartingUserId),
      airway: listAirwayFact(assessmentOfCase(record.assessments, patientAssessments)),
    });
  }
  return { readAt, cases };
}
