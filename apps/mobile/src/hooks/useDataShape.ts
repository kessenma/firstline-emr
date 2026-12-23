// apps/mobile/src/hooks/useDataShape.ts
//
// Whether this app's data shape number is too low for the server it points at
// (utils/dataShape.ts).

import { useSyncExternalStore } from 'react';
import { orgProfileStore } from '../services/OrgProfileService';
import { appTooOld } from '../services/appTooOld';
import { appIsTooOldFor } from '../utils/dataShape';

/** True while the full "This app is too old for this server" screen stands. */
export function useAppTooOld(): boolean {
  const state = useSyncExternalStore(orgProfileStore.subscribe, orgProfileStore.getSnapshot);
  const saidByServerKey = useSyncExternalStore(appTooOld.subscribe, appTooOld.getSnapshot);
  return appIsTooOldFor({ serverKey: state.serverKey, saidByServerKey, profile: state.profile });
}
