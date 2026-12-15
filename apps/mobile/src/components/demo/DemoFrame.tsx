// apps/mobile/src/components/demo/DemoFrame.tsx
//
// Wraps the signed-in screens (App.tsx). On a demo server it puts the demo banner above
// them; on every other server it renders them exactly as before, with nothing added.
//
// The banner takes the top safe area, so the screens below it must not add it again. They
// read their insets from the nearest SafeAreaProvider, which measures its own view: one
// placed under the banner reports no top inset.

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useOrgProfile } from '../../hooks/useOrgProfile';
import { DemoBanner } from './DemoBanner';

export const DemoFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { demo } = useOrgProfile();
  if (!demo) return <>{children}</>;

  return (
    <View style={styles.fill}>
      <DemoBanner notice={demo.notice} />
      <SafeAreaProvider style={styles.fill}>{children}</SafeAreaProvider>
    </View>
  );
};

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});

export default DemoFrame;
