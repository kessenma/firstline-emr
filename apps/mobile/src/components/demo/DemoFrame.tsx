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

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOrgProfile } from '../../hooks/useOrgProfile';
import { DemoBanner } from './DemoBanner';
import { WindowInsetsContext } from './windowInsets';

export const DemoFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { demo } = useOrgProfile();
  // From the app's own provider (App.tsx): the insets of the whole window.
  const windowInsets = useSafeAreaInsets();
  if (!demo) return <>{children}</>;

  return (
    <View style={styles.fill}>
      <DemoBanner notice={demo.notice} />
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
