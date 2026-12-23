// apps/mobile/src/hooks/useUploadRefusals.ts
// The changes the server refused for good (services/powersync/uploadRefusals.ts), for the
// sync sheet's banner.

import { useCallback, useSyncExternalStore } from 'react';
import {
  refusalSummary,
  uploadRefusalStore,
  type UploadRefusal,
} from '../services/powersync/uploadRefusals';

export function useUploadRefusals(): {
  refusals: readonly UploadRefusal[];
  summary: string | null;
  dismiss: () => void;
} {
  const refusals = useSyncExternalStore(uploadRefusalStore.subscribe, uploadRefusalStore.list);
  const dismiss = useCallback(() => uploadRefusalStore.dismissAll(), []);
  return { refusals, summary: refusalSummary(refusals), dismiss };
}
