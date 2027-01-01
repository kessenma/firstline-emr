// apps/mobile/src/hooks/useModule.ts
//
// The organization modules seam on the phone (docs/features/org-modules/README.md, D1, D2, D10,
// D12). Every phone check of "is surgery on?" or "is the anesthesia record on?" asks this file;
// nothing reads the Beta switches or a module list on its own
// (utils/__tests__/modules.guard.test.ts).
//
// It reads the organization profile the phone keeps (services/OrgProfileService.ts: cached per
// server, fetched on start and on foreground). A profile without `modules` (a server from before
// the seam, or no profile cached yet) means the defaults: surgery on, as the app always was. The
// anesthesia record is on when surgery is on and its Beta switch is on
// (`@firstline/shared/modules`, modulesOn).
//
// `useModule` is for screens; `moduleOnNow` / `modulesOnNow` read the same profile outside React
// (the local reminder, push taps).

import { useMemo } from 'react';
import { isModuleOn, modulesOn, type ModuleKey } from '@firstline/shared/modules';
import type { PublicOrgProfile } from '@firstline/shared/org';
import { useOrgProfile } from './useOrgProfile';

export { ANESTHESIA_RECORD_MODULE, SURGERY_MODULE, type ModuleKey } from '@firstline/shared/modules';

/** Is this module on for the organization? */
export function useModule(key: ModuleKey): boolean {
  return isModuleOn(useOrgProfile().profile, key);
}

/** Every module that is on, in list order. The same array until the profile changes. */
export function useModules(): ModuleKey[] {
  const { profile } = useOrgProfile();
  return useMemo(() => modulesOn(profile), [profile]);
}

/**
 * The profile the store holds right now. Required here, not imported at the top: screens that
 * only call useModule (and suites that stand in for useOrgProfile) never load the store's
 * storage modules through this file.
 */
function profileNow(): PublicOrgProfile | null {
  const { orgProfileStore } = require('../services/OrgProfileService') as typeof import('../services/OrgProfileService');
  // A store that has no snapshot yet reads as no profile: the defaults.
  return orgProfileStore?.getSnapshot?.()?.profile ?? null;
}

/** Is this module on right now? Same answer as useModule, for code outside React. */
export function moduleOnNow(key: ModuleKey): boolean {
  return isModuleOn(profileNow(), key);
}

/** Every module that is on right now, for code outside React. */
export function modulesOnNow(): ModuleKey[] {
  return modulesOn(profileNow());
}
