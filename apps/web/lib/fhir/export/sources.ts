// lib/fhir/export/sources.ts
//
// Export-all's sources over the database, in file order and grouped by resource type. Each reads
// by keyset on its row id and maps rows with the same mappers as the chart download, so the two
// exports can't disagree.
//
// The read-only API (Phase 7, RD7) reads the same sources with a filter: patients in the client's
// scope, given patients, rows changed in a time window (lib/fhir/api/filter.ts). Export-all passes
// none, and then every query is what it was before.

import { and, asc, eq, gt, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  medOrders,
  missions,
  notes,
  organizationProfile,
  patientCareTeam,
  patientEncounters,
  patientListItems,
  patientObservations,
  patients,
  rxOrders,
  users,
} from "@/db/schema";
import type { ListItemKind } from "@firstline/shared/clinical";
import { getOrgDisplayName } from "@/lib/org/profile";
import type { FhirResource } from "../types";
import type { MapperContext } from "../jobs/types";
import { organizationToFhir } from "../organization";
import { locationToFhir } from "../location";
import { practitionerToFhir } from "../practitioner";
import { patientToFhir } from "../patient";
import * as listItem from "../mappers/listItem";
import * as patientConditions from "../mappers/patientConditions";
import * as socialHistory from "../mappers/socialHistory";
import * as note from "../mappers/note";
import * as careTeam from "../mappers/careTeam";
import * as medOrder from "../mappers/medOrder";
import * as prescription from "../mappers/prescription";
import * as encounter from "../mappers/encounter";
import * as observation from "../mappers/observation";
import { VITAL_SIGNS } from "@firstline/shared/visits";
import {
  ENCOUNTER_COLUMNS,
  LIST_ITEM_COLUMNS,
  MED_ORDER_COLUMNS,
  NOTE_COLUMNS,
  OBSERVATION_COLUMNS,
  PATIENT_COLUMNS,
  RX_ORDER_COLUMNS,
  loadCareTeams,
  withRxItems,
} from "./load";
import { visitBmiObservations } from "./visits";
import type { ExportSource, SourceRow } from "./exportAll";
import type { ApiFilter } from "../api/types";
import {
  hasTimeWindow,
  missionCondition,
  patientCondition,
  patientRowCondition,
  timeCondition,
  timeConditionRaw,
} from "../api/filter";

const after = (column: Parameters<typeof gt>[0], value: string | null): SQL | undefined =>
  value ? gt(column, value) : undefined;

function rowsOf<T extends { id: string }>(
  rows: T[],
  map: (row: T) => FhirResource | FhirResource[] | null,
): SourceRow[] {
  return rows.map((row) => {
    const out = map(row);
    return { key: row.id, resources: out === null ? [] : Array.isArray(out) ? out : [out] };
  });
}

async function patientRows(afterId: string | null, limit: number, filter?: ApiFilter) {
  return db
    .select(PATIENT_COLUMNS)
    .from(patients)
    .where(and(after(patients.id, afterId), patientRowCondition(filter), timeCondition(patients.updatedAt, filter)))
    .orderBy(asc(patients.id))
    .limit(limit);
}

function listItemSource(kind: ListItemKind): ExportSource {
  return {
    name: `list-items:${kind}`,
    resourceType: listItem.LIST_ITEM_RESOURCE_TYPE[kind],
    async fetch(afterId, limit, ctx, filter) {
      const rows = await db
        .select(LIST_ITEM_COLUMNS)
        .from(patientListItems)
        .where(
          and(
            eq(patientListItems.kind, kind),
            after(patientListItems.id, afterId),
            patientCondition(patientListItems.patientId, filter),
            timeCondition(patientListItems.updatedAt, filter),
          ),
        )
        .orderBy(asc(patientListItems.id))
        .limit(limit);
      return rowsOf(rows, (r) => listItem.toFhir(r, ctx));
    },
  };
}

function inWindow(at: Date | null, filter: ApiFilter | undefined): boolean {
  if (!filter) return true;
  if (!at) return false;
  if (filter.since && at.getTime() <= filter.since.getTime()) return false;
  if (filter.until && at.getTime() > filter.until.getTime()) return false;
  return true;
}

/** Every source, in the order their files are written. */
export function databaseSources(): ExportSource[] {
  return [
    {
      name: "organization",
      resourceType: "Organization",
      async fetch(afterId, _limit, ctx: MapperContext, filter) {
        if (afterId) return [];
        const [profile] = await db.select().from(organizationProfile).limit(1);
        if (hasTimeWindow(filter)) {
          // With a profile row, its updated_at decides. Without one, the Organization is built from
          // the display name and has no time: it counts as unchanged for a `_since`, and is there
          // for a window without one (an API export always sets an end time).
          if (profile ? !inWindow(profile.updatedAt ?? null, filter) : !!filter?.since) return [];
        }
        const fallbackName = await getOrgDisplayName();
        return [
          { key: "organization", resources: [organizationToFhir(profile ?? {}, ctx, { fallbackName })] },
        ];
      },
    },
    {
      name: "missions",
      resourceType: "Location",
      async fetch(afterId, limit, ctx, filter) {
        const rows = await db
          .select()
          .from(missions)
          .where(
            and(
              after(missions.id, afterId),
              missionCondition(missions.id, filter),
              timeCondition(missions.updatedAt, filter),
            ),
          )
          .orderBy(asc(missions.id))
          .limit(limit);
        return rowsOf(rows, (r) => locationToFhir(r, ctx));
      },
    },
    {
      name: "staff",
      resourceType: "Practitioner",
      async fetch(afterId, limit, ctx, filter) {
        const rows = await db
          .select({
            id: users.id,
            firstName: users.firstName,
            lastName: users.lastName,
            updatedAt: users.updatedAt,
          })
          .from(users)
          .where(and(eq(users.authorized, true), after(users.id, afterId), timeCondition(users.updatedAt, filter)))
          .orderBy(asc(users.id))
          .limit(limit);
        return rowsOf(rows, (r) => practitionerToFhir(r, ctx));
      },
    },
    {
      name: "patients",
      resourceType: "Patient",
      async fetch(afterId, limit, ctx, filter) {
        return rowsOf(await patientRows(afterId, limit, filter), (r) => patientToFhir(r, ctx));
      },
    },
    {
      name: "patient-row-conditions",
      resourceType: "Condition",
      async fetch(afterId, limit, ctx, filter) {
        return rowsOf(await patientRows(afterId, limit, filter), (r) => patientConditions.toFhir(r, ctx));
      },
    },
    listItemSource("problem"),
    listItemSource("allergy"),
    listItemSource("medication"),
    {
      name: "med-orders",
      resourceType: "MedicationRequest",
      async fetch(afterId, limit, ctx, filter) {
        const rows = await db
          .select(MED_ORDER_COLUMNS)
          .from(medOrders)
          .where(
            and(
              after(medOrders.id, afterId),
              patientCondition(medOrders.patientId, filter),
              timeCondition(medOrders.updatedAt, filter),
            ),
          )
          .orderBy(asc(medOrders.id))
          .limit(limit);
        return rowsOf(rows, (r) => medOrder.toFhir(r, ctx));
      },
    },
    {
      name: "rx-orders",
      resourceType: "MedicationRequest",
      async fetch(afterId, limit, ctx, filter) {
        // A prescription changes when its row or one of its item rows does.
        const items = timeConditionRaw("i", "updated_at", filter);
        const rows = await db
          .select(RX_ORDER_COLUMNS)
          .from(rxOrders)
          .where(
            and(
              after(rxOrders.id, afterId),
              patientCondition(rxOrders.patientId, filter),
              hasTimeWindow(filter)
                ? or(
                    timeCondition(rxOrders.updatedAt, filter),
                    sql`EXISTS (SELECT 1 FROM rx_order_items i WHERE i.rx_order_id = ${rxOrders.id} AND ${items})`,
                  )
                : undefined,
            ),
          )
          .orderBy(asc(rxOrders.id))
          .limit(limit);
        return rowsOf(await withRxItems(rows), (r) => prescription.toFhirItems(r, ctx));
      },
    },
    listItemSource("surgery"),
    listItemSource("family_history"),
    {
      name: "encounters",
      resourceType: "Encounter",
      async fetch(afterId, limit, ctx, filter) {
        const rows = await db
          .select(ENCOUNTER_COLUMNS)
          .from(patientEncounters)
          .where(
            and(
              after(patientEncounters.id, afterId),
              patientCondition(patientEncounters.patientId, filter),
              timeCondition(patientEncounters.updatedAt, filter),
            ),
          )
          .orderBy(asc(patientEncounters.id))
          .limit(limit);
        return rowsOf(rows, (r) => encounter.toFhir(r, ctx));
      },
    },
    {
      name: "social-history",
      resourceType: "Observation",
      async fetch(afterId, limit, ctx, filter) {
        return rowsOf(await patientRows(afterId, limit, filter), (r) => socialHistory.toFhir(r, ctx));
      },
    },
    {
      name: "observations",
      resourceType: "Observation",
      async fetch(afterId, limit, ctx, filter) {
        const rows = await db
          .select(OBSERVATION_COLUMNS)
          .from(patientObservations)
          .where(
            and(
              after(patientObservations.id, afterId),
              patientCondition(patientObservations.patientId, filter),
              timeCondition(patientObservations.updatedAt, filter),
            ),
          )
          .orderBy(asc(patientObservations.id))
          .limit(limit);
        return rowsOf(rows, (r) => observation.toFhir(r, ctx));
      },
    },
    {
      // Each visit's BMI from its height and weight (files only, E2).
      name: "visit-bmi",
      resourceType: "Observation",
      async fetch(afterId, limit, ctx, filter) {
        // A visit's BMI changes when the visit or one of its readings does.
        const readings = timeConditionRaw("o", "updated_at", filter);
        const visits = await db
          .select({
            id: patientEncounters.id,
            patientId: patientEncounters.patientId,
            status: patientEncounters.status,
            updatedAt: patientEncounters.updatedAt,
          })
          .from(patientEncounters)
          .where(
            and(
              after(patientEncounters.id, afterId),
              patientCondition(patientEncounters.patientId, filter),
              hasTimeWindow(filter)
                ? or(
                    timeCondition(patientEncounters.updatedAt, filter),
                    sql`EXISTS (SELECT 1 FROM patient_observations o WHERE o.encounter_id = ${patientEncounters.id} AND ${readings})`,
                  )
                : undefined,
            ),
          )
          .orderBy(asc(patientEncounters.id))
          .limit(limit);
        if (!visits.length) return [];
        const measured = await db
          .select({
            id: patientObservations.id,
            encounterId: patientObservations.encounterId,
            code: patientObservations.code,
            valueNum: patientObservations.valueNum,
            unit: patientObservations.unit,
            status: patientObservations.status,
            effectiveAt: patientObservations.effectiveAt,
            updatedAt: patientObservations.updatedAt,
          })
          .from(patientObservations)
          .where(
            and(
              inArray(patientObservations.encounterId, visits.map((v) => v.id)),
              inArray(patientObservations.code, [VITAL_SIGNS.height.code, VITAL_SIGNS.weight.code]),
            ),
          );
        return rowsOf(visits, (v) => visitBmiObservations([v], measured, ctx));
      },
    },
    {
      name: "notes",
      resourceType: "DocumentReference",
      async fetch(afterId, limit, ctx, filter) {
        const rows = await db
          .select(NOTE_COLUMNS)
          .from(notes)
          .where(
            and(
              eq(notes.draft, false),
              after(notes.id, afterId),
              patientCondition(notes.patientId, filter),
              timeCondition(notes.updatedAt, filter),
            ),
          )
          .orderBy(asc(notes.id))
          .limit(limit);
        return rowsOf(rows, (r) => note.toFhir(r, ctx));
      },
    },
    {
      name: "care-teams",
      resourceType: "CareTeam",
      async fetch(afterId, limit, ctx, filter) {
        // With a time window a removal counts as a change too (the removed row's updated_at); the
        // team is then read as it is now, and a team with nobody left has no resource.
        const ids = await db
          .selectDistinct({ id: patientCareTeam.patientId })
          .from(patientCareTeam)
          .where(
            and(
              hasTimeWindow(filter) ? timeCondition(patientCareTeam.updatedAt, filter) : isNull(patientCareTeam.removedAt),
              after(patientCareTeam.patientId, afterId),
              patientCondition(patientCareTeam.patientId, filter),
            ),
          )
          .orderBy(asc(patientCareTeam.patientId))
          .limit(limit);
        const teams = await loadCareTeams(ids.map((r) => r.id));
        return rowsOf(ids, (r) =>
          careTeam.toFhir({ patientId: r.id, members: teams.get(r.id) ?? [] }, ctx),
        );
      },
    },
  ];
}
