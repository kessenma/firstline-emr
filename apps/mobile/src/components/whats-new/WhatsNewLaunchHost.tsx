// src/components/whats-new/WhatsNewLaunchHost.tsx
//
// The What's new sheet once after an update (docs/features/versions-and-whats-new/
// whats-new-in-the-apps.md, W4). Mounted once in MainNavigator, so it exists only on the main
// screens, past every full-screen gate (server choice, sign-in, waiting room, Update required,
// too old: F8). Home tells it when it is in front (whatsNew/signals.ts); the DEBUG row in
// Settings asks for it at once. The rule is whatsNew/rules.ts launchStep, the timing
// whatsNew/launchController.ts.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isDemoProfile } from '@firstline/shared/demo';
import { useAuth } from '../../contexts/AuthContext';
import { useBottomSheetManager } from '../../contexts/BottomSheetManagerContext';
import { useOrgProfile } from '../../hooks/useOrgProfile';
import { getActiveBaseUrl } from '../../config';
import { hasCompletedDataOnboarding } from '../../utils/dataOnboarding';
import { isCallScreenOpen } from '../../utils/notifications/callScreen';
import { captureLaunchState } from '../../whatsNew/launchState';
import { startLaunchController, type LaunchContext } from '../../whatsNew/launchController';
import { readerFor } from '../../whatsNew/rules';
import { readStoredSeen, writeStoredSeen } from '../../whatsNew/seenStore';
import { whatsNewSignals } from '../../whatsNew/signals';
import { usePhoneWhatsNew, webWhatsNewUrl } from '../../whatsNew/usePhoneWhatsNew';
import { WhatsNewSheet } from './WhatsNewSheet';

export function WhatsNewLaunchHost() {
  const { user } = useAuth();
  const { profile } = useOrgProfile();
  const { hasOpenSheets } = useBottomSheetManager();
  const { view, docsUrl } = usePhoneWhatsNew(readerFor(user));
  const [visible, setVisible] = useState(false);

  // The controller reads the latest values when it looks, not the ones from its start.
  const contextRef = useRef<() => LaunchContext>(() => ({ stored: null, isFreshInstall: false, isDemo: false, openLines: [] }));
  contextRef.current = () => ({
    stored: readStoredSeen(),
    isFreshInstall: captureLaunchState().isFreshInstall,
    isDemo: isDemoProfile(profile),
    openLines: view.openLines,
  });

  useEffect(
    () =>
      startLaunchController({
        signals: whatsNewSignals,
        screen: () => ({
          sheetOpen: hasOpenSheets(),
          callOpen: isCallScreenOpen(),
          dataOnboardingPending: !hasCompletedDataOnboarding(),
        }),
        context: () => contextRef.current(),
        store: writeStoredSeen,
        open: () => setVisible(true),
      }),
    [hasOpenSheets],
  );

  const close = useCallback(() => setVisible(false), []);

  return (
    <WhatsNewSheet
      visible={visible}
      onClose={close}
      view={view}
      webUrl={webWhatsNewUrl(getActiveBaseUrl())}
      docsUrl={docsUrl}
    />
  );
}
