// lib/fhir/import/ids.ts
//
// Ids of rows an import job creates, and the source system of a file.
//
// A row created by a job gets a uuid v5 of `<job id>:<resource type>:<external id>`. That gives
// two things without a schema change:
//   - idempotency: a batch replayed after a crash writes the same ids, so nothing doubles;
//   - undo can tell a row the job created (id matches) from an existing row the job only linked
//     to (a possible duplicate the admin merged), which undo must never delete.

import { derivedUuid } from "../ids";
import { normalizeServerUrl } from "../systems";

/**
 * `external_identifiers.system` for a file whose resources don't say where they came from.
 * OpenEMR's bulk export sets no `meta.source`; its ids are uuids, so two servers' files don't
 * collide under one system.
 */
export const FILE_SOURCE_SYSTEM = "urn:firstline:fhir-file";

/** Id of the row a job creates for one incoming resource. */
export function importedRowId(
  jobId: string,
  resourceType: string,
  externalId: string,
): string {
  return derivedUuid(
    `import:${jobId.toLowerCase()}:${resourceType}:${externalId}`,
  );
}

/** `external_identifiers` key for one incoming resource within a source system. */
export function linkKey(resourceType: string, externalId: string): string {
  return `${resourceType}|${externalId}`;
}

/**
 * `external_identifiers.system` for a business identifier (e.g. OpenEMR's record number) kept
 * next to the resource id, so a later import can recognise the patient by it.
 */
export function identifierSystem(
  sourceSystem: string,
  identifierSystemUri: string | null,
): string {
  return `${normalizeServerUrl(sourceSystem)}#identifier:${identifierSystemUri ?? ""}`;
}

/**
 * The source system of a file: the admin's choice; else the one `meta.source` all resources
 * share (a Firstline export); else the file's single Organization (OpenEMR's bulk export carries
 * the clinic, whose uuid is fixed per install, so two servers' files don't share links); else
 * FILE_SOURCE_SYSTEM.
 */
export function chooseSourceSystem(
  explicit: string | null | undefined,
  metaSources: ReadonlySet<string>,
  resourcesWithoutSource: number,
  organizationIds: ReadonlySet<string> = new Set(),
): string {
  if (explicit && explicit.trim()) return normalizeServerUrl(explicit);
  if (metaSources.size === 1 && resourcesWithoutSource === 0) {
    return normalizeServerUrl([...metaSources][0]);
  }
  if (organizationIds.size === 1) {
    return `${FILE_SOURCE_SYSTEM}:organization:${[...organizationIds][0]}`;
  }
  return FILE_SOURCE_SYSTEM;
}
