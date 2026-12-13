// lib/fhir/practitioner.ts
//
// Staff ⇄ FHIR Practitioner. Going out, only the name travels (support.ts → "staff"). Coming in,
// a Practitioner becomes an `imported_practitioners` row, never a user (D9).

import type { FhirContext, FromFhirResult, HumanName, Practitioner, Timestamp } from "./types";
import { normalizeServerUrl } from "./systems";
import { toFhirInstant } from "./dates";
import { clean, cleanOrNull } from "./text";

/** The users fields the mapper reads; a full users row fits this shape. */
export interface StaffInput {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  updatedAt?: Timestamp | null;
}

/**
 * Shape of an `imported_practitioners` row (table arrives in Phase 2; columns from the plan's
 * README → Data model). Ids and timestamps are added by the table.
 */
export interface ImportedPractitioner {
  /** The other server's base URL (or system URI) the person came from. */
  sourceSystem: string;
  /** `Practitioner.id` there. */
  sourceId: string;
  name: string | null;
  role: string | null;
  email: string | null;
  phone: string | null;
  /** How many imported records name this person; the import job counts them. */
  recordCount: number;
  /** Set when an admin links the person to a Firstline user; never set by import. */
  linkedUserId: string | null;
}

export interface PractitionerFromFhirContext {
  /** Where the resource came from: the other server's base URL, or a file's stated source. */
  sourceSystem: string;
}

export function practitionerToFhir(staff: StaffInput, ctx: FhirContext): Practitioner {
  const practitioner: Practitioner = {
    resourceType: "Practitioner",
    id: staff.id,
    meta: { source: normalizeServerUrl(ctx.serverUrl) },
  };
  const lastUpdated = toFhirInstant(staff.updatedAt);
  if (lastUpdated) practitioner.meta!.lastUpdated = lastUpdated;

  const given = clean(staff.firstName);
  const family = clean(staff.lastName);
  if (given || family) {
    const name: HumanName = { use: "official" };
    if (family) name.family = family;
    if (given) name.given = [given];
    practitioner.name = [name];
  }
  return practitioner;
}

/** `Dr. Amal R. Haddad`-style display text of a HumanName. */
export function formatHumanName(name: HumanName | undefined): string | null {
  if (!name) return null;
  const text = clean(name.text);
  if (text) return text;
  const parts = [
    ...(name.prefix ?? []),
    ...(name.given ?? []),
    name.family ?? "",
    ...(name.suffix ?? []),
  ]
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length ? parts.join(" ") : null;
}

export function practitionerFromFhir(
  resource: Practitioner,
  ctx: PractitionerFromFhirContext,
): FromFhirResult<ImportedPractitioner> {
  if (resource.resourceType !== "Practitioner")
    throw new Error("practitionerFromFhir: not a Practitioner");
  const warnings: string[] = [];

  const current = (resource.name ?? []).filter((n) => n.use !== "old");
  const name = formatHumanName(current.find((n) => n.use === "official") ?? current[0]);
  if (!name) warnings.push("Practitioner has no name.");

  let sourceId = clean(resource.id);
  if (!sourceId) {
    const ident = resource.identifier?.find((i) => clean(i.value));
    if (ident) {
      sourceId = ident.system ? `${ident.system}|${ident.value!.trim()}` : ident.value!.trim();
      warnings.push("Practitioner has no id; matched on its first identifier instead.");
    } else {
      sourceId = "";
      warnings.push("Practitioner has no id or identifier; it can't be matched on a later import.");
    }
  }

  const qualification = resource.qualification?.[0]?.code;
  const role =
    cleanOrNull(qualification?.text) ??
    cleanOrNull(qualification?.coding?.[0]?.display) ??
    cleanOrNull(qualification?.coding?.[0]?.code);

  const telecom = (system: "email" | "phone") =>
    cleanOrNull((resource.telecom ?? []).find((t) => t.system === system && clean(t.value))?.value);

  return {
    value: {
      sourceSystem: normalizeServerUrl(ctx.sourceSystem),
      sourceId,
      name,
      role,
      email: telecom("email"),
      phone: telecom("phone"),
      recordCount: 0,
      linkedUserId: null,
    },
    warnings,
  };
}
