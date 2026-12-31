// apps/web/lib/patient/statusSet.ts
//
// Which status set a patient follows on the server, and what the patient routes may store
// (docs/features/org-modules/README.md, D5, D6). The set follows the organization's surgery
// module (lib/modules.ts): surgical while surgery is on, telehealth (New, In care, Follow-up,
// Closed) while it is off. Missions bring their own modules in Phase 7; until then every patient,
// with or without a mission, follows the organization.
//
// What the routes do with it:
//   - create (the five create paths): a missing status or the surgical default becomes the
//     set's first value (the database default stays 'Pre-Op / Not Cleared'); any other value
//     must be of the set.
//   - update: a value of the set, or the value the patient already has.
//   - telehealth triage: picking a specialty moves New to In care in the same save.
// On a server where nobody has switched surgery off, every answer is the one given before.

import {
  isTelehealthSet,
  statusAfterSpecialtyPick,
  statusChangeProblem,
  statusOnCreate,
  statusSetFor,
  type StatusSet,
} from "@firstline/shared/patient";
import { maySetStartStatus } from "@firstline/shared/patient-dashboard";
import { isModuleEnabled, SURGERY_MODULE } from "@/lib/modules";

export type { StatusSet } from "@firstline/shared/patient";

/** The sentence a clinician gets for setting a patient back to New (D6). */
export const START_STATUS_REFUSED = "Only triage can set a patient back to New.";

/**
 * The status set the organization's patients follow. One small read of the module switches; a
 * database error reads as surgery on (today's app), so no write is refused for a read hiccup.
 */
export async function patientStatusSet(): Promise<StatusSet> {
  try {
    return statusSetFor(await isModuleEnabled(SURGERY_MODULE));
  } catch (error) {
    console.error("[statusSet] could not read the surgery module; using the surgical set", {
      error: error instanceof Error ? error.message : String(error),
    });
    return statusSetFor(true);
  }
}

export type StatusDecision = { ok: true; status: string } | { ok: false; error: string };

/**
 * The status a new patient is stored with (D5): a missing value or the surgical default becomes
 * the set's first value; any other value must be of the set.
 */
export function createStatusDecision(set: StatusSet, sent: unknown): StatusDecision {
  const status = statusOnCreate(set, typeof sent === "string" ? sent : null);
  const problem = statusChangeProblem(set, status);
  return problem ? { ok: false, error: problem } : { ok: true, status };
}

/** Same, reading the organization's set. */
export async function statusForCreate(sent: unknown): Promise<StatusDecision> {
  return createStatusDecision(await patientStatusSet(), sent);
}

/**
 * Null when an update may store `next`: a value of the patient's set, or the value it already
 * has. A clinician may not set a telehealth patient back to New (D6); the surgical start value
 * keeps today's answer, which the server never refused.
 */
export function statusUpdateProblem(
  set: StatusSet,
  next: string,
  stored: string | null | undefined,
  accountType: string | null | undefined,
): string | null {
  const problem = statusChangeProblem(set, next, stored);
  if (problem) return problem;
  if (isTelehealthSet(set) && next !== stored && !maySetStartStatus(accountType, next)) {
    return START_STATUS_REFUSED;
  }
  return null;
}

/**
 * The status a specialty pick moves the patient to (telehealth: New to In care), or null when
 * it stays. `specialties` is the list being saved.
 */
export function statusAfterPick(
  set: StatusSet,
  stored: string | null | undefined,
  specialties: readonly string[] | null | undefined,
): string | null {
  return statusAfterSpecialtyPick(set, stored, specialties);
}
