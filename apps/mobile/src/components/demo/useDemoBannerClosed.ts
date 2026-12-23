// apps/mobile/src/components/demo/useDemoBannerClosed.ts
//
// Whether the signed-in visitor closed the demo banner on this phone, and the close action
// (services/demoBannerClosed.ts). Read by DemoFrame (the banner) and by Profile, which offers
// "Leave the demo" while the banner, its usual place, is closed.

import { useCallback, useSyncExternalStore } from 'react';
import { getActiveBaseUrl } from '../../config';
import { useAuth } from '../../contexts/AuthContext';
import {
  closeDemoBanner,
  demoBannerVersion,
  isDemoBannerClosed,
  subscribeDemoBanner,
} from '../../services/demoBannerClosed';

export function useDemoBannerClosed(): { closed: boolean; close: () => void } {
  const { user } = useAuth();
  const email = user?.email ?? null;
  useSyncExternalStore(subscribeDemoBanner, demoBannerVersion);
  const closed = isDemoBannerClosed(getActiveBaseUrl(), email);
  const close = useCallback(() => closeDemoBanner(getActiveBaseUrl(), email), [email]);
  return { closed, close };
}
