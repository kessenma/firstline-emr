// apps/mobile/src/utils/patientSpecialties.ts
// Changing a patient's specialties from the phone. Only triage, coordinators
// and admins may (canChangePatientSpecialties, the rule the server applies on
// PATCH /api/patient/{id}); the request goes straight to that route, so a
// refusal shows at once instead of failing later in the upload queue.
//
// Without a connection (the request never gets an answer) the caller may pass
// `saveHere`: the pick is then written on this phone and uploads with the
// patient row as PATCH /api/patient/{id} once the phone is online
// (org-modules Phase 5: in a telehealth organization the pick also moves New to
// In care, utils/patientStatusRules.ts specialtyPickFields). A server that
// answers, even with a refusal, is never second-guessed.

import {
  canChangePatientSpecialties,
  SPECIALTY_CHANGE_DENIED_MESSAGE,
  type SpecialtyEditor,
} from '@firstline/shared/care-team';
import { serverAnswerError } from './logSafe';

export const SPECIALTY_SAVE_FAILED_MESSAGE = 'Failed to update specialty.';

export interface SaveSpecialtiesDeps {
  /** Full URL for an API path (getApiUrl). */
  apiUrl: (path: string) => string;
  token: string | null;
  fetchFn?: typeof fetch;
  /** Write the pick on this phone when the server can't be reached. */
  saveHere?: (specialties: string[]) => Promise<void>;
}

/** Where the pick was stored: on the server, or on this phone (uploads later). */
export type SpecialtySaveResult = 'server' | 'phone';

export async function savePatientSpecialties(
  user: SpecialtyEditor | null | undefined,
  patientId: string,
  specialties: string[],
  { apiUrl, token, fetchFn = fetch, saveHere }: SaveSpecialtiesDeps,
): Promise<SpecialtySaveResult> {
  if (!canChangePatientSpecialties(user)) {
    throw new Error(SPECIALTY_CHANGE_DENIED_MESSAGE);
  }
  let res: Response;
  try {
    res = await fetchFn(apiUrl(`/patient/${encodeURIComponent(patientId)}`), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ specialties }),
    });
  } catch (err) {
    // No answer at all (offline, server down): keep the pick on this phone if we may.
    if (!saveHere) throw err;
    await saveHere(specialties);
    return 'phone';
  }
  if (res.ok) return 'server';
  let message: string | undefined;
  try {
    const body = await res.json();
    if (body && typeof body.error === 'string') message = body.error;
  } catch {
    // no JSON body
  }
  throw serverAnswerError(message || SPECIALTY_SAVE_FAILED_MESSAGE, res.status);
}
