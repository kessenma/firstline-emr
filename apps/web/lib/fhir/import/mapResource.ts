// lib/fhir/import/mapResource.ts
//
// One incoming resource → what the import does with it: a write intent (patient, list item,
// practitioner, visit, vital or lab, note), a skip with a reason, or "not taken" (types
// Firstline doesn't import, counted in the report). Pure; the database decides nothing here.

import type {
  AllergyIntolerance,
  Condition,
  DocumentReference,
  Encounter,
  FamilyMemberHistory,
  FhirResource,
  MedicationRequest,
  MedicationStatement,
  Observation,
  Patient,
  Practitioner,
  Procedure,
} from "fhir/r4";
import type { ImportContext } from "../jobs/types";
import { patientFromFhir } from "../patient";
import { practitionerFromFhir } from "../practitioner";
import { toFhirDate } from "../dates";
import { clean } from "../text";
import { allergyFromFhir } from "./mappers/allergyIntolerance";
import { conditionFromFhir } from "./mappers/condition";
import { familyMemberHistoryFromFhir } from "./mappers/familyMemberHistory";
import {
  medicationRequestFromFhir,
  medicationStatementFromFhir,
} from "./mappers/medicationRequest";
import { procedureFromFhir } from "./mappers/procedure";
import { encounterFromFhir } from "./mappers/encounter";
import { observationFromFhir } from "./mappers/observation";
import { documentReferenceFromFhir } from "./mappers/documentReference";
import {
  ownIdOf,
  skip,
  type ImportIntent,
  type NotTaken,
  type PatientIntent,
  type PractitionerIntent,
} from "./mappers/shared";
import { SUMMARY_FILE } from "../send/summary";

/** Identifier types kept for matching: record numbers, never national ids. */
const KEPT_IDENTIFIER_TYPES = new Set(["MR", "PT", "PI"]);

/**
 * File name of a note Firstline sent to OpenEMR (fhir-mapping.md → Notes):
 * `Firstline <note type> <date> <first 8 of the note id> v<n>.txt`.
 */
export const FIRSTLINE_NOTE_FILE =
  /^Firstline .+ \d{4}-\d{2}-\d{2} [0-9a-f]{8} v\d+\.txt$/i;

/**
 * True for a DocumentReference Firstline sent earlier (V16): a note, or a copy of the
 * "Firstline summary" document (`Firstline summary <date> v<n>.txt`, Q17; send/summary.ts).
 */
export function isFirstlineNoteDocument(resource: DocumentReference): boolean {
  return (resource.content ?? []).some((c) => {
    const title = clean(c.attachment?.title);
    return !!title && (FIRSTLINE_NOTE_FILE.test(title) || SUMMARY_FILE.test(title));
  });
}

export type MappedResource =
  | ImportIntent
  | (NotTaken & { externalId?: string });

export function patientIntent(
  resource: Patient,
  ctx: ImportContext,
): PatientIntent | ReturnType<typeof skip> {
  if (!clean(resource.id)) return skip("Patient", "no_id");
  const { value, warnings } = patientFromFhir(resource, {
    serverUrl: ctx.serverUrl,
  });
  const intent: PatientIntent = {
    kind: "patient",
    externalId: resource.id!,
    fields: {
      firstName: value.firstName,
      lastName: value.lastName,
      dob: value.dob ? toFhirDate(value.dob) : null,
      gender: value.gender,
      phone: value.phone,
      email: value.email,
      city: value.city,
      country: value.country,
      language: value.language,
    },
    warnings,
  };
  const identifiers = value.identifiers
    .filter(
      (i) =>
        i.typeCode &&
        KEPT_IDENTIFIER_TYPES.has(i.typeCode) &&
        i.value.length <= 255,
    )
    .map((i) => ({ system: i.system, value: i.value }));
  if (identifiers.length) intent.identifiers = identifiers;
  const own = ownIdOf(resource, ctx);
  if (own) intent.ownId = own;
  return intent;
}

export function practitionerIntent(
  resource: Practitioner,
  ctx: ImportContext,
): PractitionerIntent | ReturnType<typeof skip> {
  const { value } = practitionerFromFhir(resource, {
    sourceSystem: ctx.sourceSystem,
  });
  if (!value.sourceId) return skip("Practitioner", "no_id");
  if (!value.name) return skip("Practitioner", "no_text", value.sourceId);
  return {
    kind: "practitioner",
    externalId: value.sourceId,
    name: value.name,
    role: value.role,
    email: value.email,
    phone: value.phone,
  };
}

export function mapResource(
  resource: FhirResource,
  ctx: ImportContext,
): MappedResource {
  switch (resource.resourceType) {
    case "Patient":
      return patientIntent(resource as Patient, ctx);
    case "Practitioner":
      return practitionerIntent(resource as Practitioner, ctx);
    case "Condition":
      return conditionFromFhir(resource as Condition, ctx) as ImportIntent;
    case "AllergyIntolerance":
      return allergyFromFhir(
        resource as AllergyIntolerance,
        ctx,
      ) as ImportIntent;
    case "MedicationRequest":
      return medicationRequestFromFhir(
        resource as MedicationRequest,
        ctx,
      ) as ImportIntent;
    case "MedicationStatement":
      return medicationStatementFromFhir(
        resource as MedicationStatement,
        ctx,
      ) as ImportIntent;
    case "Procedure":
      return procedureFromFhir(resource as Procedure, ctx) as ImportIntent;
    case "FamilyMemberHistory":
      return familyMemberHistoryFromFhir(
        resource as FamilyMemberHistory,
        ctx,
      ) as ImportIntent;
    case "Encounter":
      return encounterFromFhir(resource as Encounter, ctx);
    case "Observation":
      return observationFromFhir(resource as Observation, ctx);
    case "DocumentReference": {
      const doc = resource as DocumentReference;
      if (isFirstlineNoteDocument(doc))
        return skip("DocumentReference", "sent_from_firstline", doc.id);
      // Clinical notes with their text inline (Q79). The planner still checks
      // external_identifiers, so a note Firstline sent comes back as matched, not new.
      return documentReferenceFromFhir(doc, ctx);
    }
    default:
      return { kind: "not_taken", resourceType: resource.resourceType };
  }
}
