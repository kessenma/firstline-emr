// apps/mobile/src/hooks/useLeftOutPatients.ts
//
// The patients a demo visitor's lists leave out, from the cached organization profile
// (utils/setupListFilter.ts; the rule is @firstline/shared/demo, setupPatients.ts): '' on every
// non-demo server, for a surgical visitor and while no list is known, so their queries stay as
// they were. A string, so a list's query only changes when the ids do.
//
// The profile store is required here, not imported at the top (like useModule's profileNow):
// the list hooks are loaded by many screens and suites that never load the store's storage
// modules; without the store nothing is left out.

import { useSyncExternalStore } from 'react';
import { demoInfoOf } from '../utils/orgProfile';
import { leftOutMissionsKey, leftOutPatientsKey } from '../utils/setupListFilter';

type Store = typeof import('../services/OrgProfileService').orgProfileStore;

let store: Store | null | undefined;
function profileStore(): Store | null {
  if (store === undefined) {
    try {
      store = (require('../services/OrgProfileService') as typeof import('../services/OrgProfileService')).orgProfileStore;
    } catch {
      store = null;
    }
  }
  return store ?? null;
}

const noSubscribe = () => () => {};
const noSnapshot = () => null;

export function useLeftOutPatientsKey(): string {
  const s = profileStore();
  const state = useSyncExternalStore(s?.subscribe ?? noSubscribe, s?.getSnapshot ?? noSnapshot);
  return leftOutPatientsKey(demoInfoOf(state?.profile ?? null));
}

/**
 * The same for the seeded (surgical) missions a telehealth visitor's lists leave out
 * (@firstline/shared/demo, setupMissions.ts): '' everywhere else.
 */
export function useLeftOutMissionsKey(): string {
  const s = profileStore();
  const state = useSyncExternalStore(s?.subscribe ?? noSubscribe, s?.getSnapshot ?? noSnapshot);
  return leftOutMissionsKey(demoInfoOf(state?.profile ?? null));
}
