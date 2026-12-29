// packages/shared/src/my-cases/missionRoleLabels.ts
//
// The words for a mission's markers (docs/features/anesthesia: leads are visible on a mission).
// A marker is a mark an admin puts on a person for one mission. It is never a kind of account,
// and its label says nothing about a person's training.
//
// Every screen reads the words here and none spells a lead's label itself
// (apps/web/lib/missionRoleLabels.guard.test.ts), so a rename is one edit in this file.
import type { MissionRole } from './api';

export interface MissionRoleWords {
  /** One person: shown after a name, and as the title where the marker is set. */
  label: string;
  /** Several people. */
  plural: string;
  /** One line under the title where an admin sets the marker. */
  description: string;
}

export const MISSION_ROLE_LABELS: Record<MissionRole, MissionRoleWords> = {
  planner: {
    label: 'Planner',
    plural: 'Planners',
    description: 'They build the list in a draft and publish it. Admins can always plan.',
  },
  anesthesia_lead: {
    label: 'Anesthesia lead',
    plural: 'Anesthesia leads',
    description: 'Puts anesthesia providers on cases and publishes; plans nothing else.',
  },
  surgical_lead: {
    label: 'Surgical lead',
    plural: 'Surgical leads',
    description: "Leads the mission's surgeons. A label after their name: it does not let them plan or publish. For members of this mission.",
  },
};

/** The markers shown as a label after a person's name. A planner is not a lead. */
export const LEAD_ROLES = ['anesthesia_lead', 'surgical_lead'] as const satisfies readonly MissionRole[];
export type LeadRole = (typeof LEAD_ROLES)[number];

/** A marker row as far as a label needs it (the settings answer's `roles`, a phone's rows). */
export interface MarkerOfPerson {
  userId: string | null;
  role: string;
}

/**
 * The lead labels a person holds on a mission, anesthesia first. Empty for everyone else, for
 * a marker this build does not know, and while the mission's markers are not loaded.
 */
export function leadLabelsOf(roles: readonly MarkerOfPerson[] | null | undefined, userId: string | null | undefined): string[] {
  if (!roles || !userId) return [];
  return LEAD_ROLES.filter((lead) => roles.some((r) => r.userId === userId && r.role === lead)).map(
    (lead) => MISSION_ROLE_LABELS[lead].label,
  );
}

/** The same on one line of text, the labels joined by " · ", or null when the person has none. */
export function leadLabelOf(roles: readonly MarkerOfPerson[] | null | undefined, userId: string | null | undefined): string | null {
  const labels = leadLabelsOf(roles, userId);
  return labels.length ? labels.join(' · ') : null;
}

/** What an admin is told when the person they mark must be on the mission and is not. */
export function membersOnlyRefusal(role: MissionRole): string {
  return `Only a member of this mission can be marked ${MISSION_ROLE_LABELS[role].label.toLowerCase()}.`;
}
