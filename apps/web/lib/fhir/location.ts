// lib/fhir/location.ts
//
// missions row ⇄ FHIR Location. A mission is where and when a team treats patients; its
// Location carries the place (city, country), the public hospital names and a status. Files
// only (support.ts → "organization").

import type { FhirContext, FromFhirResult, Location, Timestamp } from "./types";
import { normalizeServerUrl } from "./systems";
import { organizationId, reference } from "./ids";
import { fromFhirDateTime, toFhirInstant } from "./dates";
import { clean, cleanOrNull } from "./text";

export type MissionStatus = "planned" | "active" | "completed";

/** The missions fields the mapper reads; a full row fits this shape. */
export interface MissionInput {
  id: string;
  name: string;
  country?: string | null;
  city?: string | null;
  description?: string | null;
  status?: MissionStatus | string | null;
  hospitals?: Array<{ name: string; visibility?: "public" | "private" | string | null }> | null;
  updatedAt?: Timestamp | null;
}

export interface MissionFromFhir {
  name: string | null;
  country: string | null;
  city: string | null;
  description: string | null;
  status: MissionStatus;
  sourceId: string | null;
  sourceUpdatedAt: Date | null;
}

/** Hospitals marked private are left out, as they are on every page outside the staff app. */
function publicHospitalNames(hospitals: MissionInput["hospitals"]): string[] {
  return (hospitals ?? [])
    .filter((h) => (h.visibility ?? "public") !== "private")
    .map((h) => clean(h.name))
    .filter((n): n is string => !!n);
}

export function locationToFhir(mission: MissionInput, ctx: FhirContext): Location {
  const location: Location = {
    resourceType: "Location",
    id: mission.id,
    meta: { source: normalizeServerUrl(ctx.serverUrl) },
    // A completed mission no longer treats patients; planned and active ones are in use.
    status: mission.status === "completed" ? "inactive" : "active",
    mode: "instance",
    managingOrganization: reference("Organization", organizationId(ctx.serverUrl)),
  };
  const lastUpdated = toFhirInstant(mission.updatedAt);
  if (lastUpdated) location.meta!.lastUpdated = lastUpdated;

  const name = clean(mission.name);
  if (name) location.name = name;

  const hospitals = Array.from(new Set(publicHospitalNames(mission.hospitals)));
  if (hospitals.length) location.alias = hospitals;

  const description = clean(mission.description);
  if (description) location.description = description;

  const city = clean(mission.city);
  const country = clean(mission.country);
  if (city || country) {
    location.address = { ...(city ? { city } : {}), ...(country ? { country } : {}) };
  }

  return location;
}

export function locationFromFhir(resource: Location): FromFhirResult<MissionFromFhir> {
  if (resource.resourceType !== "Location") throw new Error("locationFromFhir: not a Location");
  const warnings: string[] = [];
  const country = cleanOrNull(resource.address?.country);
  if (!country) warnings.push("Location has no country; a mission needs one.");
  const name = cleanOrNull(resource.name);
  if (!name) warnings.push("Location has no name; a mission needs one.");
  return {
    value: {
      name,
      country,
      city: cleanOrNull(resource.address?.city),
      description: cleanOrNull(resource.description),
      status:
        resource.status === "inactive"
          ? "completed"
          : resource.status === "suspended"
            ? "planned"
            : "active",
      sourceId: cleanOrNull(resource.id),
      sourceUpdatedAt: fromFhirDateTime(resource.meta?.lastUpdated),
    },
    warnings,
  };
}
