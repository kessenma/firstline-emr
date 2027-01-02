// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// lib/anesthesia/missionUse.ts
// "Used" on a mission, read from the anesthesia records (docs/features/anesthesia/
// drugs-on-a-mission/README.md, D3; phase DR1). The one count of drugs by drug: the mission
// statistics plan calls this function instead of writing a second one (its F10).
//
//   used        the doses of the mission's cases that are not struck, per drug and unit: the sum
//               and the number of cases. A drug is its list key, else the name as typed. The
//               unit is as typed: "mg" and "ml" of one drug are two lines, and so are "mg" and
//               "MG".
//   dripTotals  the total a person filled in when a drip was stopped, one line per drip. Listed
//               apart: never added to the doses and never added to each other.
//
// NOTHING IS CONVERTED, nothing is added across units and nothing is rounded: Postgres adds the
// numbers as exact decimals and hands the sum over as text. No patient, no case id and no author
// leaves this file. The lines are in the order of their names, never of a number.
//
// A demo visitor reads the cases of their own space only (demoSpaceFilter); on an organization's
// server every case has no space, and the filter matches them all.
import { and, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { caseDoses, caseInfusionSteps, surgicalCases } from "@/db/schema";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import type { DripTotalLine, UsedLine } from "./missionDrugsShape";

/** Only entries that happened inside it are read. Both ends are optional and inclusive. */
export interface UseRange {
  from?: Date;
  to?: Date;
}

type Space = { demoSpace?: string | null };

const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" }) || (a < b ? -1 : a > b ? 1 : 0);

export async function usedOnMission(missionId: string, session: Space, range: UseRange = {}): Promise<UsedLine[]> {
  // A dose picked from the list is counted under its key; a typed one under its name as typed.
  const key = sql<string | null>`nullif(${caseDoses.drugKey}, '')`;
  const typedName = sql<string | null>`case when nullif(${caseDoses.drugKey}, '') is null then ${caseDoses.drug} end`;
  const rows = await db
    .select({
      drugKey: key,
      drug: sql<string>`min(${caseDoses.drug})`,
      unit: caseDoses.unit,
      sum: sql<string>`trim_scale(sum(${caseDoses.dose}))::text`,
      cases: sql<number>`count(distinct ${caseDoses.caseId})::int`,
    })
    .from(caseDoses)
    .innerJoin(surgicalCases, eq(surgicalCases.id, caseDoses.caseId))
    .where(
      and(
        eq(surgicalCases.missionId, missionId),
        demoSpaceFilter(surgicalCases.demoSpace, session),
        eq(caseDoses.status, "final"),
        range.from ? gte(caseDoses.happenedAt, range.from) : undefined,
        range.to ? lte(caseDoses.happenedAt, range.to) : undefined,
      ),
    )
    .groupBy(key, typedName, caseDoses.unit);
  return rows
    .map((r) => ({ drug: r.drug, drugKey: r.drugKey, unit: r.unit, sum: r.sum, cases: r.cases }))
    .sort((a, b) => byName(a.drug, b.drug) || byName(a.unit, b.unit) || byName(a.drugKey ?? "", b.drugKey ?? ""));
}

export async function dripTotalsOnMission(missionId: string, session: Space, range: UseRange = {}): Promise<DripTotalLine[]> {
  const rows = await db
    .select({
      id: caseInfusionSteps.id,
      drug: caseInfusionSteps.drug,
      drugKey: sql<string | null>`nullif(${caseInfusionSteps.drugKey}, '')`,
      total: sql<string>`trim_scale(${caseInfusionSteps.total})::text`,
      unit: caseInfusionSteps.totalUnit,
    })
    .from(caseInfusionSteps)
    .innerJoin(surgicalCases, eq(surgicalCases.id, caseInfusionSteps.caseId))
    .where(
      and(
        eq(surgicalCases.missionId, missionId),
        demoSpaceFilter(surgicalCases.demoSpace, session),
        eq(caseInfusionSteps.status, "final"),
        // Only a stop carries a total (the record's own rule, infusions.ts).
        isNotNull(caseInfusionSteps.total),
        range.from ? gte(caseInfusionSteps.happenedAt, range.from) : undefined,
        range.to ? lte(caseInfusionSteps.happenedAt, range.to) : undefined,
      ),
    );
  return rows
    .sort((a, b) => byName(a.drug, b.drug) || byName(a.unit ?? "", b.unit ?? "") || byName(a.id, b.id))
    .map((r) => ({ drug: r.drug, drugKey: r.drugKey, total: r.total, unit: r.unit ?? "" }));
}
