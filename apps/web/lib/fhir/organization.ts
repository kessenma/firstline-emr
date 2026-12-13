// lib/fhir/organization.ts
//
// organization_profile (one row per server) ⇄ FHIR Organization. Files only: an Organization is
// exported, never imported into the profile or sent (support.ts → "organization").

import type { ContactPoint, FhirContext, FromFhirResult, Organization, Timestamp } from "./types";
import { ORGANIZATION_TYPE, normalizeServerUrl } from "./systems";
import { organizationId } from "./ids";
import { fromFhirDateTime, toFhirInstant } from "./dates";
import { clean, cleanOrNull } from "./text";

/** The organization_profile fields the mapper reads; a full row fits this shape. */
export interface OrganizationProfileInput {
  name?: string | null;
  shortName?: string | null;
  legalName?: string | null;
  /** Free text, one address line per line. */
  address?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  website?: string | null;
  updatedAt?: Timestamp | null;
}

export interface OrganizationToFhirOptions {
  /**
   * Name to use when the profile has none (the product name the app shows instead). An
   * Organization needs a name or an identifier.
   */
  fallbackName?: string;
}

export interface OrganizationFromFhir {
  name: string | null;
  shortName: string | null;
  legalName: string | null;
  address: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  website: string | null;
  sourceId: string | null;
  sourceUpdatedAt: Date | null;
}

export function organizationToFhir(
  profile: OrganizationProfileInput,
  ctx: FhirContext,
  options: OrganizationToFhirOptions = {},
): Organization {
  const org: Organization = {
    resourceType: "Organization",
    id: organizationId(ctx.serverUrl),
    meta: { source: normalizeServerUrl(ctx.serverUrl) },
    active: true,
    type: [
      { coding: [{ system: ORGANIZATION_TYPE, code: "prov", display: "Healthcare Provider" }] },
    ],
  };
  const lastUpdated = toFhirInstant(profile.updatedAt);
  if (lastUpdated) org.meta!.lastUpdated = lastUpdated;

  const name = clean(profile.name) ?? clean(profile.legalName) ?? clean(options.fallbackName);
  if (name) org.name = name;

  const alias = [clean(profile.shortName), clean(profile.legalName)].filter(
    (a): a is string => !!a && a !== name,
  );
  if (alias.length) org.alias = Array.from(new Set(alias));

  const telecom: ContactPoint[] = [];
  const phone = clean(profile.contactPhone);
  if (phone) telecom.push({ system: "phone", value: phone, use: "work" });
  const email = clean(profile.contactEmail);
  if (email) telecom.push({ system: "email", value: email, use: "work" });
  const website = clean(profile.website);
  if (website) telecom.push({ system: "url", value: website, use: "work" });
  if (telecom.length) org.telecom = telecom;

  const address = clean(profile.address);
  if (address) {
    const lines = address
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    org.address = [{ use: "work", text: lines.join(", "), line: lines }];
  }

  return org;
}

export function organizationFromFhir(resource: Organization): FromFhirResult<OrganizationFromFhir> {
  if (resource.resourceType !== "Organization")
    throw new Error("organizationFromFhir: not an Organization");
  const warnings: string[] = [];
  const telecom = (value: ContactPoint["system"]) =>
    cleanOrNull((resource.telecom ?? []).find((t) => t.system === value && clean(t.value))?.value);
  const addr = resource.address?.[0];
  const addressText =
    addr && addr.line?.length
      ? [...addr.line, [addr.postalCode, addr.city].filter(Boolean).join(" "), addr.country]
          .map((l) => clean(l ?? undefined))
          .filter(Boolean)
          .join("\n")
      : cleanOrNull(addr?.text);
  if (!clean(resource.name)) warnings.push("Organization has no name.");
  return {
    value: {
      name: cleanOrNull(resource.name),
      shortName: cleanOrNull(resource.alias?.[0]),
      legalName: null,
      address: addressText || null,
      contactEmail: telecom("email"),
      contactPhone: telecom("phone"),
      website: telecom("url"),
      sourceId: cleanOrNull(resource.id),
      sourceUpdatedAt: fromFhirDateTime(resource.meta?.lastUpdated),
    },
    warnings,
  };
}
