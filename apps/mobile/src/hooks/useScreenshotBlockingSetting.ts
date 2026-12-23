// apps/mobile/src/hooks/useScreenshotBlockingSetting.ts
//
// Feeds the organisation's "block screenshots" setting (admin Privacy Settings, served in
// /api/org/profile) to the screen protection (services/secureScreen.ts). Mounted once, in
// App, beside useOrgProfileSync: the profile is fetched at launch and on foreground, and
// the cached one is used offline. It also starts the iOS reminder after a screenshot of a
// patient screen (startScreenshotReminders).

import { useEffect } from 'react';
import { useOrgProfile } from './useOrgProfile';
import { blocksScreenshots } from '../utils/orgProfile';
import { setScreenshotBlocking, startScreenshotReminders } from '../services/secureScreen';

export function useScreenshotBlockingSetting(): void {
  const { profile } = useOrgProfile();
  const on = blocksScreenshots(profile);
  useEffect(() => {
    setScreenshotBlocking(on);
  }, [on]);
  useEffect(() => startScreenshotReminders(), []);
}
