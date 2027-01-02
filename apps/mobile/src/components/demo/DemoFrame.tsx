// apps/mobile/src/components/demo/DemoFrame.tsx
//
// Wraps the signed-in screens (App.tsx). On a demo server it puts the demo banner above
// them; on every other server it renders them exactly as before, with nothing added.
//
// The banner takes the top safe area, so the screens below it must not add it again. They
// read their insets from the nearest SafeAreaProvider, which measures its own view: one
// placed under the banner reports no top inset.
//
// Bottom sheets are drawn over the whole window, banner included, by a provider above this
// frame. They take the window's insets from WindowInsetsContext (see windowInsets.ts).
//
// The banner can be closed (useDemoBannerClosed). Only the banner goes: the frame keeps its
// shape, so the screens stay mounted, and the provider below then reports the status bar
// again, as it measures its own place on the screen.
//
// On a demo the profile is read again once the signed-in screens appear: with the visitor's
// session it comes back narrowed by their answer to "Surgical missions or telehealth?"
// (org-modules D14), and the banner then offers the switch (services/demoSetup.ts).

import React, { useCallback, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOrgProfile } from '../../hooks/useOrgProfile';
import type { DemoSetup } from '@firstline/shared/demo';
import { DemoBanner } from './DemoBanner';
import { useDemoBannerClosed } from './useDemoBannerClosed';
import { WindowInsetsContext } from './windowInsets';

export const DemoFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { demo } = useOrgProfile();
  // From the app's own provider (App.tsx): the insets of the whole window.
  const windowInsets = useSafeAreaInsets();
  const banner = useDemoBannerClosed();
  const onDemo = demo !== null;
  useEffect(() => {
    if (!onDemo) return;
    // Loaded when used: suites that draw the frame mock little.
    const { orgProfileStore } = require('../../services/OrgProfileService') as typeof import('../../services/OrgProfileService');
    void orgProfileStore.refresh().catch(() => undefined);
  }, [onDemo]);
  const switchSetup = useCallback(async (to: DemoSetup): Promise<string | null> => {
    const { switchDemoSetup } = require('../../services/demoSetup') as typeof import('../../services/demoSetup');
    const outcome = await switchDemoSetup(to);
    return outcome.ok ? null : outcome.error;
  }, []);
  if (!demo) return <>{children}</>;

  return (
    <View style={styles.fill}>
      {banner.closed ? null : (
        <DemoBanner notice={demo.notice} onClose={banner.close} setup={demo.setup} onSwitchSetup={switchSetup} />
      )}
      <WindowInsetsContext.Provider value={windowInsets}>
        <SafeAreaProvider style={styles.fill}>{children}</SafeAreaProvider>
      </WindowInsetsContext.Provider>
    </View>
  );
};

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});

export default DemoFrame;
