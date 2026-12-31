// packages/shared/src/demo/setupPatients.ts
//
// A telehealth visitor's patient lists (Gxza Health demo, org-modules D14;
// docs/features/demo-per-visitor.md, "Surgical missions or telehealth"). Every visitor's space
// holds a copy of each seeded patient, and the seed is a surgical mission (orthopedic
// specialties, surgical statuses), so the lists of a visitor who answered "Telehealth" leave the
// space's copies of the seeded patients out. The copies stay in the space: switching back to
// surgical lists them again, as the visitor left them. A chart opened by its address or id still
// opens; only the lists leave them out.
//
// One rule for both clients, so they can't drift:
// - The web's lists (apps/web/lib/demo/setupPatients.ts) ask `setupLeavesOutSeedCopies` and leave
//   out, in SQL, every id that is the space's copy of a seeded patient.
// - The server sends those same ids to a visitor's phone as `demo.leftOutPatients` (the profile
//   its own session reads); the phone's synced lists leave out `patientIdsLeftOut(demo)`.

import type { DemoSetup } from './setup';
import type { DemoInfo } from './types';

/** True when a visitor's lists leave out their space's copies of the seeded (surgical) patients. */
export function setupLeavesOutSeedCopies(setup: DemoSetup | null | undefined): boolean {
  return setup === 'telehealth';
}

/**
 * The patient ids a visitor's lists leave out, read from the profile's `demo` block: the
 * server's `leftOutPatients` while the answer leaves the seed copies out, else none (a surgical
 * visitor, no answer, a profile from a server that sends no list, every non-demo server).
 */
export function patientIdsLeftOut(demo: Pick<DemoInfo, 'setup' | 'leftOutPatients'> | null | undefined): string[] {
  if (!demo || !setupLeavesOutSeedCopies(demo.setup)) return [];
  const ids = demo.leftOutPatients;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string' && id.length > 0) : [];
}

/** The same rule over rows that are already loaded: `rows` without the ones left out. */
export function listedForSetup<T extends { id: string }>(
  rows: readonly T[],
  demo: Pick<DemoInfo, 'setup' | 'leftOutPatients'> | null | undefined,
): T[] {
  const leftOut = new Set(patientIdsLeftOut(demo));
  return leftOut.size === 0 ? [...rows] : rows.filter((row) => !leftOut.has(row.id));
}
