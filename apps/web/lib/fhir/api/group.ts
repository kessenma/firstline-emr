// lib/fhir/api/group.ts
//
// A mission as a FHIR Group (RD21, Q136): `type` person, `actual` true, `name` the mission's name,
// `quantity` its patient count, no `member` list (clients use `Group/<id>/$export?_type=Patient`).
// A client sees only the missions in its scope (all missions for an All-patients client). Read
// and search here; the Group export is P7-C's.

import { and, asc, eq, gt, inArray, sql, type SQL } from "drizzle-orm";
import { db as appDb } from "@/db";
import { missions } from "@/db/schema";
import type { GroupResource } from "./api";
import type { MapperContext } from "../jobs/types";
import { resourceMeta } from "../mappers/common";
import { isUuid } from "../ids";
import { missionCondition, timeCondition } from "./filter";
import type { ApiFilter } from "./types";

type GroupDb = Pick<typeof appDb, "select" | "execute">;

export interface MissionGroupRow {
  id: string;
  name: string;
  updatedAt: Date | string | null;
}

/** Pure: one mission as a Group. */
export function missionToGroup(row: MissionGroupRow, quantity: number, ctx: MapperContext): GroupResource {
  return {
    resourceType: "Group",
    id: row.id,
    meta: resourceMeta(ctx, row.updatedAt),
    type: "person",
    actual: true,
    name: row.name,
    quantity: Math.max(0, Math.trunc(quantity)),
  };
}

/** Patients per mission, for the given missions. */
async function patientCounts(db: GroupDb, ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!ids.length) return out;
  const result = await db.execute(sql`
    SELECT mission_id::text AS id, count(*)::int AS n FROM patients
    WHERE mission_id = ANY(ARRAY[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::uuid[])
    GROUP BY mission_id`);
  for (const r of result.rows as Array<{ id: string; n: number | string }>) out.set(r.id, Number(r.n));
  return out;
}

/** Escapes `%`, `_` and `\` for a LIKE pattern. */
function likePrefix(value: string): string {
  return `${value.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export interface GroupQuery {
  filter: ApiFilter;
  /** `_id` values (ANDed lists already intersected); undefined = any. */
  ids?: string[];
  /** `name` values: each must be a case-insensitive prefix of the name (FHIR string search). */
  names?: string[];
  /** Database window from `_lastUpdated` (refined by the caller on meta.lastUpdated). */
  since?: Date;
  until?: Date;
  afterId: string | null;
  limit: number;
}

/** Missions in scope matching the query, in id order, as Groups (with their ids as keys). */
export async function loadGroups(
  query: GroupQuery,
  ctx: MapperContext,
  db: GroupDb = appDb,
): Promise<Array<{ key: string; resource: GroupResource }>> {
  if (query.ids && query.ids.filter(isUuid).length === 0) return [];
  const conditions: Array<SQL | undefined> = [
    query.afterId ? gt(missions.id, query.afterId) : undefined,
    missionCondition(missions.id, query.filter),
    query.ids ? inArray(missions.id, query.ids.filter(isUuid)) : undefined,
    timeCondition(missions.updatedAt, { missionIds: null, since: query.since, until: query.until }),
    ...(query.names ?? []).map((n) => sql`${missions.name} ILIKE ${likePrefix(n)}`),
  ];
  const rows = await db
    .select({ id: missions.id, name: missions.name, updatedAt: missions.updatedAt })
    .from(missions)
    .where(and(...conditions))
    .orderBy(asc(missions.id))
    .limit(query.limit);
  const counts = await patientCounts(db, rows.map((r) => r.id));
  return rows.map((r) => ({ key: r.id, resource: missionToGroup(r, counts.get(r.id) ?? 0, ctx) }));
}

/** One mission as a Group if it exists and is in scope, else null. */
export async function readGroup(
  id: string,
  filter: ApiFilter,
  ctx: MapperContext,
  db: GroupDb = appDb,
): Promise<GroupResource | null> {
  if (!isUuid(id)) return null;
  const [row] = await db
    .select({ id: missions.id, name: missions.name, updatedAt: missions.updatedAt })
    .from(missions)
    .where(and(eq(missions.id, id), missionCondition(missions.id, filter)))
    .limit(1);
  if (!row) return null;
  const counts = await patientCounts(db, [row.id]);
  return missionToGroup(row, counts.get(row.id) ?? 0, ctx);
}
