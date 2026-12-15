// lib/fhir/api/capability.ts
//
// The API's CapabilityStatement (`GET /api/fhir/metadata`, S8). Pure. Resource types come from the
// `support.ts` rows the file export carries (RD7) plus Group (missions, RD21); search parameters
// are the phase file's table; bulk export at system, Patient and Group level.
// Canonicals checked against Bulk Data 3.0.0 on 2026-12-14 (CapabilityStatement-bulk-data.json,
// OperationDefinition-{export,patient-export,group-export}.json).

import type { CapabilityStatement, CapabilityStatementRestResource } from "fhir/r4";
import { SUPPORT } from "../support";
import { API_RESOURCE_TYPES, type ApiResourceType } from "./types";

export const BULK_DATA_CAPABILITY = "http://hl7.org/fhir/uv/bulkdata/CapabilityStatement/bulk-data";
export const EXPORT_OPERATION = {
  system: "http://hl7.org/fhir/uv/bulkdata/OperationDefinition/export",
  patient: "http://hl7.org/fhir/uv/bulkdata/OperationDefinition/patient-export",
  group: "http://hl7.org/fhir/uv/bulkdata/OperationDefinition/group-export",
} as const;

type SearchParamType = "token" | "date" | "reference" | "string";

const COMMON: Array<[string, SearchParamType]> = [
  ["_id", "token"],
  ["_lastUpdated", "date"],
];

/** Search parameters per type (phase file → Flows → Search). `_count` and `_cursor` on all. */
export const SEARCH_PARAMS: Record<ApiResourceType, Array<[string, SearchParamType]>> = {
  Patient: [...COMMON, ["identifier", "token"]],
  Condition: [["patient", "reference"], ...COMMON],
  AllergyIntolerance: [["patient", "reference"], ...COMMON],
  MedicationRequest: [["patient", "reference"], ...COMMON],
  Procedure: [["patient", "reference"], ...COMMON],
  FamilyMemberHistory: [["patient", "reference"], ...COMMON],
  Encounter: [["patient", "reference"], ...COMMON],
  Observation: [["patient", "reference"], ["category", "token"], ...COMMON],
  DocumentReference: [["patient", "reference"], ...COMMON],
  CareTeam: [["patient", "reference"], ...COMMON],
  Organization: [...COMMON],
  Location: [...COMMON],
  Practitioner: [...COMMON],
  Group: [...COMMON, ["name", "string"]],
};

/** Types the file export carries, from `support.ts` (RD7). */
export function fileExportTypes(): string[] {
  const out = new Set<string>();
  for (const row of SUPPORT) {
    if (row.fileExport.status !== "yes" || !row.resources) continue;
    for (const r of row.resources) out.add(r);
  }
  return [...out];
}

const DELETIONS_NOTE =
  "Searches list current records only. Records deleted outright are listed in the `deleted` " +
  "files of a bulk export with `_since` (kept 365 days); a read of a deleted id answers 410.";
const GROUP_NOTE =
  "Each mission is a Group (no member list). A Group export with `_since` returns records " +
  "changed since then; it doesn't add older records of patients who joined the mission later.";

/**
 * The statement for this server. `date` is passed in (the route uses the release or now), so the
 * builder stays pure.
 */
export function buildCapabilityStatement(args: { fhirBase: string; date: string; version?: string }): CapabilityStatement {
  const exported = new Set(fileExportTypes());
  const types = API_RESOURCE_TYPES.filter((t) => t === "Group" || exported.has(t));
  const resource: CapabilityStatementRestResource[] = types.map((type) => {
    const entry: CapabilityStatementRestResource = {
      type,
      interaction: [{ code: "read" }, { code: "search-type" }],
      // Every resource has `meta.versionId` and reads send it as an ETag (version.ts); old
      // versions aren't kept, so no vread or history.
      versioning: "versioned",
      readHistory: false,
      conditionalRead: "not-match",
      searchParam: SEARCH_PARAMS[type].map(([name, kind]) => ({ name, type: kind })),
    };
    if (type === "Patient") {
      entry.operation = [{ name: "export", definition: EXPORT_OPERATION.patient }];
    }
    if (type === "Group") {
      entry.operation = [{ name: "export", definition: EXPORT_OPERATION.group }];
      entry.documentation = GROUP_NOTE;
    }
    return entry;
  });

  return {
    resourceType: "CapabilityStatement",
    status: "active",
    date: args.date,
    kind: "instance",
    instantiates: [BULK_DATA_CAPABILITY],
    software: { name: "Firstline", ...(args.version ? { version: args.version } : {}) },
    implementation: {
      description: "Firstline read-only FHIR API",
      url: args.fhirBase,
    },
    fhirVersion: "4.0.1",
    format: ["json"],
    rest: [
      {
        mode: "server",
        documentation: `Read-only. ${DELETIONS_NOTE}`,
        security: {
          service: [
            {
              coding: [
                {
                  system: "http://terminology.hl7.org/CodeSystem/restful-security-service",
                  code: "SMART-on-FHIR",
                },
              ],
            },
          ],
          description: "SMART Backend Services: client_credentials with a signed JWT (RS384 or ES384).",
        },
        resource,
        operation: [{ name: "export", definition: EXPORT_OPERATION.system }],
      },
    ],
  };
}
