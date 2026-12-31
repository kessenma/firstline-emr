// packages/shared/src/demo/setupMissions.ts
//
// A telehealth visitor's mission lists (Gxza Health demo, org-modules D14;
// docs/features/demo-per-visitor.md, "Surgical missions or telehealth"). The seed's missions are
// surgical ("Amman Orthopedic Mission", its post-op follow-up clinic), and a visitor who answered
// "Telehealth" read them in Profile under My Programs. Like the seeded patients
// (setupPatients.ts), that visitor's lists leave them out; nothing is removed, and switching back
// to surgical lists them again. A mission opened by its id still opens.
//
// One rule for both clients, so they can't drift:
// - The web's lists (apps/web/lib/demo/setupMissions.ts) leave the seeded missions out on the
//   server, for the same answer as the patients (`setupLeavesOutSeedCopies`).
// - The server sends the same ids to a visitor's phone as `demo.leftOutMissions` (the profile
//   its own session reads); the phone's synced lists leave out `missionIdsLeftOut(demo)`.

import { setupLeavesOutSeedCopies } from './setupPatients';
import type { DemoInfo } from './types';

/**
 * The mission ids a visitor's lists leave out, read from the profile's `demo` block: the
 * server's `leftOutMissions` while the answer leaves the seed out, else none (a surgical
 * visitor, no answer, a server that sends no list, every non-demo server).
 */
export function missionIdsLeftOut(demo: Pick<DemoInfo, 'setup' | 'leftOutMissions'> | null | undefined): string[] {
  if (!demo || !setupLeavesOutSeedCopies(demo.setup)) return [];
  const ids = demo.leftOutMissions;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string' && id.length > 0) : [];
}

/** The same rule over missions that are already loaded: `rows` without the ones left out. */
export function missionsListedForSetup<T extends { id: string }>(
  rows: readonly T[],
  demo: Pick<DemoInfo, 'setup' | 'leftOutMissions'> | null | undefined,
): T[] {
  const leftOut = new Set(missionIdsLeftOut(demo));
  return leftOut.size === 0 ? [...rows] : rows.filter((row) => !leftOut.has(row.id));
}
