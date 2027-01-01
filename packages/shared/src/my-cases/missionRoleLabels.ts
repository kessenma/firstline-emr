// packages/shared/src/my-cases/missionRoleLabels.ts
//
// The words for a mission's markers (docs/features/anesthesia: leads are visible on a mission).
// A marker is a mark an admin puts on a person for one mission. It is never a kind of account,
// and its label says nothing about a person's training.
//
// Every screen reads the words here and none spells a lead's label itself
// (apps/web/lib/missionRoleLabels.guard.test.ts), so a rename is one edit in this file.
//
// 1 Jan 2027 (Kyle): the two marks read "Head of anesthesia" and "Head of surgery". The word
// "lead" is kept for a patient's care team ("Surgeon (Lead)"), which is another thing. Only the
// words changed: the marker keys, the code names and the rights are as they were.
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
    label: 'Head of anesthesia',
    plural: 'Heads of anesthesia',
    description: 'Puts anesthesia providers on cases and publishes; plans nothing else.',
  },
  surgical_lead: {
    label: 'Head of surgery',
    plural: 'Heads of surgery',
    description: "Leads the mission's surgeons. A label: it does not let them plan, publish or open any chart. For members of this mission.",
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

/**
 * A marker's label inside a sentence: "head of anesthesia", "heads of anesthesia". It starts
 * with a consonant, so the article before it is "a".
 */
export function missionRoleInSentence(role: MissionRole, many = false): string {
  const words = MISSION_ROLE_LABELS[role];
  return (many ? words.plural : words.label).toLowerCase();
}

/** What an admin is told when the person they mark must be on the mission and is not. */
export function membersOnlyRefusal(role: MissionRole): string {
  return `Only a member of this mission can be marked ${missionRoleInSentence(role)}.`;
}
