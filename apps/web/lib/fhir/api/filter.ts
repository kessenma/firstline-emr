// lib/fhir/api/filter.ts
//
// SQL conditions for an ApiFilter (RD6, RD7, RD10): which patients a source may read (all, the
// client's missions, given patient ids) and which rows changed in the time window. Used by the
// export sources (export/sources.ts) for search and bulk; export-all passes no filter and its
// queries don't change. No database handle here: conditions only.

import { and, gt, inArray, lte, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { patients } from "@/db/schema";
import type { ApiFilter } from "./types";

const NOTHING = sql`false`;

/** True when the filter can't match anything (a mission-scoped client with no missions). */
export function filterIsEmpty(filter: ApiFilter | undefined): boolean {
  if (!filter) return false;
  if (filter.missionIds !== null && filter.missionIds.length === 0) return true;
  if (filter.patientIds && filter.patientIds.length === 0) return true;
  return false;
}

/**
 * Rows of patients the filter allows, for a table with a `patient_id` column. Undefined = no
 * condition (export-all). For the `patients` table itself use `patientRowCondition`.
 */
export function patientCondition(patientIdColumn: AnyPgColumn, filter: ApiFilter | undefined): SQL | undefined {
  if (!filter) return undefined;
  if (filterIsEmpty(filter)) return NOTHING;
  const parts: SQL[] = [];
  if (filter.patientIds) parts.push(inArray(patientIdColumn, filter.patientIds));
  if (filter.missionIds !== null) {
    parts.push(
      sql`${patientIdColumn} IN (SELECT ${patients.id} FROM ${patients} WHERE ${inArray(patients.missionId, filter.missionIds)})`,
    );
  }
  return parts.length ? and(...parts) : undefined;
}

/** The same rule on the `patients` table. */
export function patientRowCondition(filter: ApiFilter | undefined): SQL | undefined {
  if (!filter) return undefined;
  if (filterIsEmpty(filter)) return NOTHING;
  const parts: SQL[] = [];
  if (filter.patientIds) parts.push(inArray(patients.id, filter.patientIds));
  if (filter.missionIds !== null) parts.push(inArray(patients.missionId, filter.missionIds));
  return parts.length ? and(...parts) : undefined;
}

/** Locations (missions) a mission-scoped client may read. */
export function missionCondition(missionIdColumn: AnyPgColumn, filter: ApiFilter | undefined): SQL | undefined {
  if (!filter || filter.missionIds === null) return undefined;
  if (filter.missionIds.length === 0) return NOTHING;
  return inArray(missionIdColumn, filter.missionIds);
}

/** `since < updated_at <= until` on one column. */
export function timeCondition(updatedAtColumn: AnyPgColumn, filter: ApiFilter | undefined): SQL | undefined {
  if (!filter) return undefined;
  const parts: SQL[] = [];
  if (filter.since) parts.push(gt(updatedAtColumn, filter.since));
  if (filter.until) parts.push(lte(updatedAtColumn, filter.until));
  return parts.length ? and(...parts) : undefined;
}

/** Whether the filter has a time window at all. */
export function hasTimeWindow(filter: ApiFilter | undefined): boolean {
  return !!filter && (!!filter.since || !!filter.until);
}

/**
 * The same window as raw SQL over a column name of a correlated subquery (e.g. readings of a
 * visit, item rows of a prescription). `alias` and `column` are code constants, never input.
 */
export function timeConditionRaw(alias: string, column: string, filter: ApiFilter | undefined): SQL | undefined {
  if (!filter) return undefined;
  const col = sql.raw(`${alias}.${column}`);
  const parts: SQL[] = [];
  if (filter.since) parts.push(sql`${col} > ${filter.since.toISOString()}::timestamptz`);
  if (filter.until) parts.push(sql`${col} <= ${filter.until.toISOString()}::timestamptz`);
  return parts.length ? and(...parts) : undefined;
}
