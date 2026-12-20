// apps/mobile/src/screens/anesthesia/prototypeScreen.tsx
// What the three anesthesia prototype screens share: the app's tab bar stays hidden under this
// screen's own key (as the patient chart does), a clock that ticks once a second for the
// timers, and the frame with the prototype banner that every prototype screen carries.
import React, { useCallback, useEffect, useId, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useTabBarVisibility } from '../../contexts/TabBarVisibilityContext';
import { useAnesthesiaPrototype } from '../../hooks/useAnesthesiaPrototype';
import { spacing, typography } from '../../utils/theme';
import { BigButton, PrototypeBanner } from '../../components/patient-chart/anesthesia/parts';

/** Hides the tab bar while the screen is focused, under a key of its own. */
export function useHideTabBar(): void {
  const { hideTabBar, showTabBar } = useTabBarVisibility();
  const key = `anesthesia:${useId()}`;
  useFocusEffect(
    useCallback(() => {
      hideTabBar(key);
      return () => showTabBar(key);
    }, [hideTabBar, showTabBar, key]),
  );
}

/** The current time, refreshed every `intervalMs` while mounted. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/**
 * The frame of a prototype screen: safe area, the banner, then the screen. With the device
 * setting off it shows only a way back, so a screen left open can't be used after the switch
 * is turned off.
 */
export const PrototypeScreen: React.FC<{ children: React.ReactNode; onBack: () => void }> = ({ children, onBack }) => {
  const colors = useThemeColors();
  const { enabled } = useAnesthesiaPrototype();
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'left', 'right', 'bottom']}>
      <PrototypeBanner />
      {enabled ? (
        children
      ) : (
        <View style={styles.off}>
          <Text style={[styles.offText, { color: colors.text }]}>The anesthesia record prototype is turned off in Settings.</Text>
          <BigButton label="Back" variant="outline" onPress={onBack} />
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  off: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.base,
    justifyContent: 'center',
  },
  offText: {
    fontSize: typography.fontSize.md,
    textAlign: 'center',
  },
});
