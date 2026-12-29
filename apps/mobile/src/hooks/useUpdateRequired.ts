// apps/mobile/src/hooks/useUpdateRequired.ts
//
// What the server said when this app's build is below its minimum (services/updateRequired.ts),
// or null. App.tsx shows the "Update Firstline" notice while it is set.

import { useSyncExternalStore } from 'react';
import type { UpdateRequiredBody } from '@firstline/shared/version';
import { updateRequired } from '../services/updateRequired';

export function useUpdateRequired(): UpdateRequiredBody | null {
  return useSyncExternalStore(updateRequired.subscribe, updateRequired.getSnapshot);
}
