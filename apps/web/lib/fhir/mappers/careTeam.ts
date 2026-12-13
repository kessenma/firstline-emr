// lib/fhir/mappers/careTeam.ts
//
// A patient's care team → one CareTeam, members and roles as text only (support.ts →
// care_team: staff never cross automatically, D9). Emails and user ids are left out. The id is
// uuid v5 of `<patient id>:care-team`.

import { ROLE_LABELS, type CareTeamRole } from "@firstline/shared/care-team";
import type { MapperContext } from "../jobs/types";
import type { CareTeam, CareTeamParticipant, Timestamp } from "./fhirTypes";
import { patientFieldId } from "../ids";
import { toFhirInstant, parseTimestamp } from "../dates";
import { clean } from "../text";
import { patientReference, resourceMeta } from "./common";

/** Field name for the CareTeam's derived id. Keep the spelling: it is part of every id. */
export const CARE_TEAM_FIELD = "care-team";

export interface CareTeamMemberInput {
  firstName?: string | null;
  lastName?: string | null;
  role: CareTeamRole | string;
  isLead?: boolean | null;
  assignedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CareTeamInput {
  patientId: string;
  /** Current members only (rows with `removed_at` set are left out by the caller). */
  members: CareTeamMemberInput[];
}

/** Role words as the chart shows them, without the "(Lead)" the surgeon label carries. */
export function roleText(role: string): string {
  const label = ROLE_LABELS[role as CareTeamRole];
  return label ? label.replace(/\s*\(Lead\)$/, "") : role;
}

function latest(values: Array<Timestamp | null | undefined>): Date | undefined {
  let best: Date | undefined;
  for (const v of values) {
    const d = parseTimestamp(v);
    if (d && (!best || d > best)) best = d;
  }
  return best;
}

/** The CareTeam, or null when the patient has no current member. */
export function toFhir(row: CareTeamInput, ctx: MapperContext): CareTeam | null {
  if (row.members.length === 0) return null;
  const participant: CareTeamParticipant[] = row.members.map((m) => {
    const name = [clean(m.firstName), clean(m.lastName)].filter(Boolean).join(" ");
    const p: CareTeamParticipant = {
      role: [{ text: roleText(m.role) }, ...(m.isLead ? [{ text: "Lead" }] : [])],
      member: { display: name || "Unnamed staff member" },
    };
    const start = toFhirInstant(m.assignedAt);
    if (start) p.period = { start };
    return p;
  });
  return {
    resourceType: "CareTeam",
    id: patientFieldId(row.patientId, CARE_TEAM_FIELD),
    meta: resourceMeta(ctx, latest(row.members.map((m) => m.updatedAt ?? m.assignedAt))),
    status: "active",
    name: "Care team",
    subject: patientReference(row.patientId),
    participant,
  };
}
