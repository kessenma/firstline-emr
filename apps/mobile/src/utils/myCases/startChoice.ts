// Docs: https://docs.firstline.care/clinicians/mobile-app/
// apps/mobile/src/utils/myCases/startChoice.ts
// D7 on the phone: joining a care team or picking a case no longer moves a patient to
// **Peri-Op / In Surgery**; starting a case does (POST /api/my-cases/cases/{id}/start, which sets
// the status on the server). When someone picks that status, the phone starts the patient's
// nearest planned case, as the web dashboard does: today's first, else the closest day within
// 7 days either side. With no such case it says so and changes nothing.
// Pure: no React Native imports.

import { addDays } from '@firstline/shared/my-cases';
import type { PhoneCase } from './rows';

export const IN_SURGERY = 'Peri-Op / In Surgery';

/** How far from today a planned case may be and still be started from the status picker. */
export const START_WINDOW_DAYS = 7;

const dayDistance = (a: string, b: string): number => Math.round(Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

/**
 * The case to start for a patient, or null: planned, not cancelled, its day within
 * START_WINDOW_DAYS of today (in the mission's time, `todayOf`). Today's first by room order;
 * otherwise the nearest day (a past day before a future one at the same distance).
 */
export function caseToStart(
  cases: readonly Pick<PhoneCase, 'id' | 'patientId' | 'missionId' | 'status' | 'cancelledAt' | 'plannedOn' | 'listPosition' | 'createdAt'>[],
  patientId: string,
  todayOf: (c: { missionId: string | null }) => string,
): string | null {
  const fit = cases.filter((c) => {
    if (c.patientId !== patientId || c.status !== 'planned' || c.cancelledAt || !c.plannedOn) return false;
    const today = todayOf(c);
    return c.plannedOn >= addDays(today, -START_WINDOW_DAYS) && c.plannedOn <= addDays(today, START_WINDOW_DAYS);
  });
  if (fit.length === 0) return null;
  fit.sort((a, b) => {
    const da = dayDistance(a.plannedOn!, todayOf(a));
    const db = dayDistance(b.plannedOn!, todayOf(b));
    if (da !== db) return da - db;
    if (a.plannedOn !== b.plannedOn) return a.plannedOn!.localeCompare(b.plannedOn!);
    const pa = a.listPosition ?? Number.MAX_SAFE_INTEGER;
    const pb = b.listPosition ?? Number.MAX_SAFE_INTEGER;
    if (pa !== pb) return pa - pb;
    return a.createdAt.localeCompare(b.createdAt);
  });
  return fit[0]!.id;
}

export const NO_CASE_TO_START =
  'This patient has no planned case within a week of today. Plan a case first: the status moves to In Surgery when the case starts.';
export const START_NEEDS_CONNECTION =
  "Starting the case needs a connection to the server. Nothing was changed: try again when you're online.";

export type StartOutcome =
  /** The case started on the server; the status follows by sync. */
  | { kind: 'started'; caseId: string }
  /** Nothing changed; `message` says why. */
  | { kind: 'not_started'; message: string };

/** What to tell the person after the start route answered (apiClient: status 0 = no connection). */
export function outcomeOfStart(caseId: string, answer: { status: number; error?: string }): StartOutcome {
  if (answer.status >= 200 && answer.status < 300) return { kind: 'started', caseId };
  if (answer.status === 0) return { kind: 'not_started', message: START_NEEDS_CONNECTION };
  return { kind: 'not_started', message: answer.error || "The case couldn't be started." };
}
