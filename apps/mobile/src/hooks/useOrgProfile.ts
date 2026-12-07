// apps/mobile/src/hooks/useOrgProfile.ts
//
// The organization of the server the app points at: its name and logo.
// `useOrgProfile()` works anywhere (no provider needed). `useOrgProfileSync()` is
// mounted once in App.tsx: it fetches on start and refreshes on foreground.

import { useEffect, useSyncExternalStore } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import type { PublicOrgProfile } from '@firstline/shared/org';
import { orgProfileStore } from '../services/OrgProfileService';
import { FIRSTLINE_NAME, hasOrgName } from '../utils/orgProfile';

export interface OrgProfileView {
  /** Null when the server has no profile (or none is cached yet). */
  profile: PublicOrgProfile | null;
  /** The organization's name, or "Firstline". */
  displayName: string;
  /** True when the organization set its own name. */
  isNamed: boolean;
  /** Logo to show; null means show the Firstline mark. */
  logoUri: string | null;
}

export function useOrgProfile(): OrgProfileView {
  const state = useSyncExternalStore(orgProfileStore.subscribe, orgProfileStore.getSnapshot);
  const profile = state.profile;
  return {
    profile,
    displayName: profile?.displayName || FIRSTLINE_NAME,
    isNamed: hasOrgName(profile),
    logoUri: state.logoUri,
  };
}

export function useOrgProfileSync(): void {
  useEffect(() => {
    orgProfileStore.refresh();
    let previous: AppStateStatus = AppState.currentState;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && previous !== 'active') {
        orgProfileStore.refreshIfStale();
      }
      previous = next;
    });
    return () => sub.remove();
  }, []);
}
