// apps/mobile/src/components/demo/useDemoBannerClosed.ts
//
// Whether the signed-in visitor closed the demo banner on this phone, and the close and reopen
// actions (services/demoBannerClosed.ts). Read by DemoFrame (the banner), by Profile, which
// offers "Leave the demo" while the banner, its usual place, is closed, and by the header's
// demo mark (DemoHeaderMark), which shows the banner again.

import { useCallback, useSyncExternalStore } from 'react';
import { getActiveBaseUrl } from '../../config';
import { useAuth } from '../../contexts/AuthContext';
import {
  closeDemoBanner,
  demoBannerVersion,
  isDemoBannerClosed,
  reopenDemoBanner,
  subscribeDemoBanner,
} from '../../services/demoBannerClosed';

export function useDemoBannerClosed(): { closed: boolean; close: () => void; reopen: () => void } {
  const { user } = useAuth();
  const email = user?.email ?? null;
  useSyncExternalStore(subscribeDemoBanner, demoBannerVersion);
  const closed = isDemoBannerClosed(getActiveBaseUrl(), email);
  const close = useCallback(() => closeDemoBanner(getActiveBaseUrl(), email), [email]);
  const reopen = useCallback(() => reopenDemoBanner(getActiveBaseUrl(), email), [email]);
  return { closed, close, reopen };
}
