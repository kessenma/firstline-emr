// lib/fhir/api/resolve.ts
//
// Read by id (RD8, RD20): finds the resource a client asked for, applying its patient scope.
//
// - Patient-owned types: the owner patient comes from the row with that id (patient, list item,
//   visit, reading, note, prescription line, medicine-order line by its own uuid) or, for ids
//   without a row, from the derived-id index. A patient outside the client's scope is not found.
//   The patient's resources are then built by the chart download's code (load.ts +
//   patientResources), so a read returns exactly what search and export return.
// - Location, Organization, Practitioner: their own row (Location only for scoped missions).
// - Group: the mission (group.ts).
// - Not found but recorded as deleted outright (fhir_deleted_resources), with the record in the
//   client's scope: `gone` (410). Otherwise `not_found` (404), the same for out of scope and
//   unknown, so nothing outside the scope can be probed.

import { and, eq, sql } from "drizzle-orm";
import { db as appDb } from "@/db";
import { missions, organizationProfile, users } from "@/db/schema";
import { getOrgDisplayName } from "@/lib/org/profile";
import type { MapperContext } from "../jobs/types";
import type { FhirResource } from "../types";
import { isUuid, organizationId } from "../ids";
import { locationToFhir } from "../location";
import { organizationToFhir } from "../organization";
import { practitionerToFhir } from "../practitioner";
import { loadPatientExportData } from "../export/load";
import { patientResources } from "../export/patientBundle";
import { derivedIndex as defaultIndex, type DerivedIndex } from "./derivedIndex";
import { missionCondition } from "./filter";
import { readGroup } from "./group";
import { PATIENT_RESOURCE_TYPES, type ApiFilter, type ApiResourceType } from "./types";

type ResolveDb = Pick<typeof appDb, "select" | "execute">;

export type Resolution =
  | { kind: "found"; resource: FhirResource; patientId: string | null }
  | { kind: "gone" }
  | { kind: "not_found" };

export interface ResolveOptions {
  filter: ApiFilter;
  ctx: MapperContext;
  index?: DerivedIndex;
  db?: ResolveDb;
}

const NOT_FOUND: Resolution = { kind: "not_found" };
const PATIENT_TYPES = new Set<string>(PATIENT_RESOURCE_TYPES);
/** Types that can have ids without a row (RF6). */
const DERIVED_TYPES = new Set<string>(["Condition", "Observation", "CareTeam", "MedicationRequest"]);

/** Patients owning a row with this id, by the tables that can hold `type`. */
async function rowOwners(db: ResolveDb, type: ApiResourceType, id: string): Promise<string[]> {
  const parts: ReturnType<typeof sql>[] = [];
  switch (type) {
    case "Patient":
      parts.push(sql`SELECT id::text AS patient_id FROM patients WHERE id = ${id}`);
      break;
    case "Condition":
    case "AllergyIntolerance":
    case "Procedure":
    case "FamilyMemberHistory":
      parts.push(sql`SELECT patient_id::text FROM patient_list_items WHERE id = ${id}`);
      break;
    case "MedicationRequest":
      parts.push(sql`SELECT patient_id::text FROM patient_list_items WHERE id = ${id}`);
      parts.push(sql`SELECT o.patient_id::text FROM rx_order_items i JOIN rx_orders o ON o.id = i.rx_order_id WHERE i.id = ${id}`);
      parts.push(sql`SELECT patient_id::text FROM med_orders m WHERE json_typeof(m.medications) = 'array' AND EXISTS (
        SELECT 1 FROM json_array_elements(m.medications) l
        WHERE lower(l->>'id') = ${id} OR lower(l->>'_id') = ${id})`);
      break;
    case "Encounter":
      parts.push(sql`SELECT patient_id::text FROM patient_encounters WHERE id = ${id}`);
      break;
    case "Observation":
      parts.push(sql`SELECT patient_id::text FROM patient_observations WHERE id = ${id}`);
      break;
    case "DocumentReference":
      parts.push(sql`SELECT patient_id::text FROM notes WHERE id = ${id}`);
      break;
    default:
      break;
  }
  if (!parts.length) return [];
  const result = await db.execute(sql.join(parts, sql` UNION `));
  return [...new Set((result.rows as Array<{ patient_id: string }>).map((r) => r.patient_id))];
}

/** Which of `patientIds` exist, and which of those the filter allows. */
async function patientsInScope(
  db: ResolveDb,
  patientIds: string[],
  filter: ApiFilter,
): Promise<{ existing: string[]; inScope: string[] }> {
  if (!patientIds.length) return { existing: [], inScope: [] };
  const result = await db.execute(sql`
    SELECT id::text AS id, mission_id::text AS mission_id FROM patients
    WHERE id = ANY(ARRAY[${sql.join(patientIds.map((p) => sql`${p}`), sql`, `)}]::uuid[])`);
  const rows = result.rows as Array<{ id: string; mission_id: string | null }>;
  const allowed = (m: string | null) => filter.missionIds === null || (!!m && filter.missionIds.includes(m));
  return {
    existing: rows.map((r) => r.id),
    inScope: rows.filter((r) => allowed(r.mission_id) && (!filter.patientIds || filter.patientIds.includes(r.id))).map((r) => r.id),
  };
}

/**
 * Whether a deletion record of this resource exists that the client may know of (RD19 scope:
 * every record for an All-patients client, else the record's mission in the client's missions).
 */
export async function deletedInScope(
  db: ResolveDb,
  resourceType: string,
  id: string,
  filter: ApiFilter,
): Promise<boolean> {
  if (filter.missionIds !== null && filter.missionIds.length === 0) return false;
  const scope =
    filter.missionIds === null
      ? sql``
      : sql`AND mission_id = ANY(ARRAY[${sql.join(filter.missionIds.map((m) => sql`${m}`), sql`, `)}]::uuid[])`;
  const result = await db.execute(sql`
    SELECT 1 FROM fhir_deleted_resources
    WHERE resource_type = ${resourceType} AND resource_id = ${id} ${scope} LIMIT 1`);
  return (result.rows as unknown[]).length > 0;
}

async function resolvePatientOwned(
  db: ResolveDb,
  type: ApiResourceType,
  id: string,
  opts: ResolveOptions,
): Promise<Resolution> {
  const owners = await rowOwners(db, type, id);
  if (!owners.length && DERIVED_TYPES.has(type)) {
    const owner = await (opts.index ?? defaultIndex).lookup(id, opts.ctx.now());
    if (owner) owners.push(owner);
  }
  const { existing, inScope } = await patientsInScope(db, owners, opts.filter);
  for (const patientId of inScope) {
    const data = await loadPatientExportData(patientId, db);
    if (!data) continue;
    const resource = patientResources(data, opts.ctx).find((r) => r.resourceType === type && r.id === id);
    if (resource) return { kind: "found", resource, patientId };
  }
  // The record (or its patient) exists but isn't the client's to see: not found, whatever was
  // deleted before.
  if (existing.length && !inScope.length) return NOT_FOUND;
  return (await deletedInScope(db, type, id, opts.filter)) ? { kind: "gone" } : NOT_FOUND;
}

/** The organization as export-all writes it. */
async function readOrganization(db: ResolveDb, id: string, ctx: MapperContext): Promise<FhirResource | null> {
  if (id !== organizationId(ctx.serverUrl)) return null;
  const [profile] = await db.select().from(organizationProfile).limit(1);
  const fallbackName = await getOrgDisplayName();
  return organizationToFhir(profile ?? {}, ctx, { fallbackName }) as FhirResource;
}

/** Finds `<type>/<id>` for a client with `filter` (RD8, RD20, RD21). */
export async function resolveResource(type: ApiResourceType, rawId: string, opts: ResolveOptions): Promise<Resolution> {
  const db = opts.db ?? appDb;
  const id = rawId.toLowerCase();
  if (!isUuid(id)) return NOT_FOUND;

  if (PATIENT_TYPES.has(type)) return resolvePatientOwned(db, type, id, opts);

  switch (type) {
    case "Group": {
      const group = await readGroup(id, opts.filter, opts.ctx, db);
      if (group) return { kind: "found", resource: group as FhirResource, patientId: null };
      // A deleted mission is recorded as its Location (RD18).
      return (await deletedInScope(db, "Location", id, opts.filter)) ? { kind: "gone" } : NOT_FOUND;
    }
    case "Location": {
      const [row] = await db
        .select()
        .from(missions)
        .where(and(eq(missions.id, id), missionCondition(missions.id, opts.filter)))
        .limit(1);
      if (row) return { kind: "found", resource: locationToFhir(row, opts.ctx) as FhirResource, patientId: null };
      return (await deletedInScope(db, "Location", id, opts.filter)) ? { kind: "gone" } : NOT_FOUND;
    }
    case "Organization": {
      const org = await readOrganization(db, id, opts.ctx);
      return org ? { kind: "found", resource: org, patientId: null } : NOT_FOUND;
    }
    case "Practitioner": {
      const [row] = await db
        .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, updatedAt: users.updatedAt })
        .from(users)
        .where(and(eq(users.id, id), eq(users.authorized, true)))
        .limit(1);
      return row ? { kind: "found", resource: practitionerToFhir(row, opts.ctx) as FhirResource, patientId: null } : NOT_FOUND;
    }
    default:
      return NOT_FOUND;
  }
}
