// apps/mobile/src/utils/patientSpecialties.ts
// Changing a patient's specialties from the phone. Only triage, coordinators
// and admins may (canChangePatientSpecialties, the rule the server applies on
// PATCH /api/patient/{id}); the request goes straight to that route, so a
// refusal shows at once instead of failing later in the upload queue.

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
}

export async function savePatientSpecialties(
  user: SpecialtyEditor | null | undefined,
  patientId: string,
  specialties: string[],
  { apiUrl, token, fetchFn = fetch }: SaveSpecialtiesDeps,
): Promise<void> {
  if (!canChangePatientSpecialties(user)) {
    throw new Error(SPECIALTY_CHANGE_DENIED_MESSAGE);
  }
  const res = await fetchFn(apiUrl(`/patient/${encodeURIComponent(patientId)}`), {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ specialties }),
  });
  if (res.ok) return;
  let message: string | undefined;
  try {
    const body = await res.json();
    if (body && typeof body.error === 'string') message = body.error;
  } catch {
    // no JSON body
  }
  throw serverAnswerError(message || SPECIALTY_SAVE_FAILED_MESSAGE, res.status);
}
