// lib/fhir/export/sources.ts
//
// Export-all's sources over the database, in file order and grouped by resource type. Each reads
// by keyset on its row id and maps rows with the same mappers as the chart download, so the two
// exports can't disagree.

import { and, asc, eq, gt, inArray, isNull, type SQL } from "drizzle-orm";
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

async function patientRows(afterId: string | null, limit: number) {
  return db
    .select(PATIENT_COLUMNS)
    .from(patients)
    .where(after(patients.id, afterId))
    .orderBy(asc(patients.id))
    .limit(limit);
}

function listItemSource(kind: ListItemKind): ExportSource {
  return {
    name: `list-items:${kind}`,
    resourceType: listItem.LIST_ITEM_RESOURCE_TYPE[kind],
    async fetch(afterId, limit, ctx) {
      const rows = await db
        .select(LIST_ITEM_COLUMNS)
        .from(patientListItems)
        .where(and(eq(patientListItems.kind, kind), after(patientListItems.id, afterId)))
        .orderBy(asc(patientListItems.id))
        .limit(limit);
      return rowsOf(rows, (r) => listItem.toFhir(r, ctx));
    },
  };
}

/** Every source, in the order their files are written. */
export function databaseSources(): ExportSource[] {
  return [
    {
      name: "organization",
      resourceType: "Organization",
      async fetch(afterId, _limit, ctx: MapperContext) {
        if (afterId) return [];
        const [profile] = await db.select().from(organizationProfile).limit(1);
        const fallbackName = await getOrgDisplayName();
        return [
          { key: "organization", resources: [organizationToFhir(profile ?? {}, ctx, { fallbackName })] },
        ];
      },
    },
    {
      name: "missions",
      resourceType: "Location",
      async fetch(afterId, limit, ctx) {
        const rows = await db
          .select()
          .from(missions)
          .where(after(missions.id, afterId))
          .orderBy(asc(missions.id))
          .limit(limit);
        return rowsOf(rows, (r) => locationToFhir(r, ctx));
      },
    },
    {
      name: "staff",
      resourceType: "Practitioner",
      async fetch(afterId, limit, ctx) {
        const rows = await db
          .select({
            id: users.id,
            firstName: users.firstName,
            lastName: users.lastName,
            updatedAt: users.updatedAt,
          })
          .from(users)
          .where(and(eq(users.authorized, true), after(users.id, afterId)))
          .orderBy(asc(users.id))
          .limit(limit);
        return rowsOf(rows, (r) => practitionerToFhir(r, ctx));
      },
    },
    {
      name: "patients",
      resourceType: "Patient",
      async fetch(afterId, limit, ctx) {
        return rowsOf(await patientRows(afterId, limit), (r) => patientToFhir(r, ctx));
      },
    },
    {
      name: "patient-row-conditions",
      resourceType: "Condition",
      async fetch(afterId, limit, ctx) {
        return rowsOf(await patientRows(afterId, limit), (r) => patientConditions.toFhir(r, ctx));
      },
    },
    listItemSource("problem"),
    listItemSource("allergy"),
    listItemSource("medication"),
    {
      name: "med-orders",
      resourceType: "MedicationRequest",
      async fetch(afterId, limit, ctx) {
        const rows = await db
          .select(MED_ORDER_COLUMNS)
          .from(medOrders)
          .where(after(medOrders.id, afterId))
          .orderBy(asc(medOrders.id))
          .limit(limit);
        return rowsOf(rows, (r) => medOrder.toFhir(r, ctx));
      },
    },
    {
      name: "rx-orders",
      resourceType: "MedicationRequest",
      async fetch(afterId, limit, ctx) {
        const rows = await db
          .select(RX_ORDER_COLUMNS)
          .from(rxOrders)
          .where(after(rxOrders.id, afterId))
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
      async fetch(afterId, limit, ctx) {
        const rows = await db
          .select(ENCOUNTER_COLUMNS)
          .from(patientEncounters)
          .where(after(patientEncounters.id, afterId))
          .orderBy(asc(patientEncounters.id))
          .limit(limit);
        return rowsOf(rows, (r) => encounter.toFhir(r, ctx));
      },
    },
    {
      name: "social-history",
      resourceType: "Observation",
      async fetch(afterId, limit, ctx) {
        return rowsOf(await patientRows(afterId, limit), (r) => socialHistory.toFhir(r, ctx));
      },
    },
    {
      name: "observations",
      resourceType: "Observation",
      async fetch(afterId, limit, ctx) {
        const rows = await db
          .select(OBSERVATION_COLUMNS)
          .from(patientObservations)
          .where(after(patientObservations.id, afterId))
          .orderBy(asc(patientObservations.id))
          .limit(limit);
        return rowsOf(rows, (r) => observation.toFhir(r, ctx));
      },
    },
    {
      // Each visit's BMI from its height and weight (files only, E2).
      name: "visit-bmi",
      resourceType: "Observation",
      async fetch(afterId, limit, ctx) {
        const visits = await db
          .select({
            id: patientEncounters.id,
            patientId: patientEncounters.patientId,
            status: patientEncounters.status,
          })
          .from(patientEncounters)
          .where(after(patientEncounters.id, afterId))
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
      async fetch(afterId, limit, ctx) {
        const rows = await db
          .select(NOTE_COLUMNS)
          .from(notes)
          .where(and(eq(notes.draft, false), after(notes.id, afterId)))
          .orderBy(asc(notes.id))
          .limit(limit);
        return rowsOf(rows, (r) => note.toFhir(r, ctx));
      },
    },
    {
      name: "care-teams",
      resourceType: "CareTeam",
      async fetch(afterId, limit, ctx) {
        const ids = await db
          .selectDistinct({ id: patientCareTeam.patientId })
          .from(patientCareTeam)
          .where(and(isNull(patientCareTeam.removedAt), after(patientCareTeam.patientId, afterId)))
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
