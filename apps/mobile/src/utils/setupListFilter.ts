// apps/mobile/src/utils/setupListFilter.ts
//
// The phone's half of "a telehealth demo visitor's lists leave out the surgical seed copies"
// (org-modules D14; the rule is @firstline/shared/demo, setupPatients.ts, which the web's lists
// follow too). The phone's lists come from sync, which holds every patient of the visitor's
// space; the profile that visitor's own session reads names the copies to leave out
// (`demo.leftOutPatients`) while the answer is telehealth. The lists (dashboard, cards, patient
// search) add the condition below to their SQL, so paging and counts agree with what is shown.
// A chart opened by its id (usePatient, a link, a notice) reads `patients` directly and still
// opens. Surgical visitors and every non-demo server get no condition: their SQL is as before.

import { missionIdsLeftOut, patientIdsLeftOut } from '@firstline/shared/demo';
import type { DemoInfo } from '@firstline/shared/demo';

/** The ids to leave out as one JSON text: '' when none (the dependency of a list's query). */
export function leftOutPatientsKey(demo: Pick<DemoInfo, 'setup' | 'leftOutPatients'> | null | undefined): string {
  const ids = patientIdsLeftOut(demo);
  return ids.length > 0 ? JSON.stringify(ids) : '';
}

/**
 * The condition for a list's WHERE over `patients`, `patient_list` or patientListRows():
 * "not one of the ids left out". Null when nothing is left out (`key` is ''). Push `condition`
 * to the conditions and `param` to the parameters.
 */
export function leftOutPatientsFilter(key: string, alias?: string): { condition: string; param: string } | null {
  if (!key) return null;
  const id = alias ? `${alias}.id` : 'id';
  return { condition: `${id} NOT IN (SELECT value FROM json_each(?))`, param: key };
}

/**
 * The seeded (surgical) missions a telehealth visitor's lists leave out (`demo.leftOutMissions`,
 * @firstline/shared/demo setupMissions.ts) as one JSON text: '' when none. hooks/useMissions.ts
 * leaves them out of every mission list (Profile, its Edit sheet, the filters).
 */
export function leftOutMissionsKey(demo: Pick<DemoInfo, 'setup' | 'leftOutMissions'> | null | undefined): string {
  const ids = missionIdsLeftOut(demo);
  return ids.length > 0 ? JSON.stringify(ids) : '';
}

/** `rows` without the missions named in `key` (leftOutMissionsKey); the same rows when it is ''. */
export function missionsListed<T extends { id: string }>(rows: T[], key: string): T[] {
  if (!key) return rows;
  const out = new Set(JSON.parse(key) as string[]);
  return rows.filter((row) => !out.has(row.id));
}
