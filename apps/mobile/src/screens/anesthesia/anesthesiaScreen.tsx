// apps/mobile/src/screens/anesthesia/anesthesiaScreen.tsx
// What the anesthesia record's screens share: the app's tab bar stays hidden under this
// screen's own key (as the patient chart does), a clock that ticks once a second for the
// timers, and the frame with the Beta line that every screen of the record carries. Beside
// the Beta line the frame offers the Stanford Emergency Manual (plan D19), so it is one tap
// away on every tab of a case and from inside an open form.
import React, { useCallback, useEffect, useId, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useTabBarVisibility } from '../../contexts/TabBarVisibilityContext';
import { useAnesthesiaFeature } from '../../hooks/useAnesthesiaFeature';
import { FEATURE_OFF_SCREEN } from '../../utils/anesthesia/feature';
import { spacing, typography } from '../../utils/theme';
import { EmergencyManualEntry } from '../../components/patient-chart/anesthesia/EmergencyManualEntry';
import { BetaLine, BigButton } from '../../components/patient-chart/anesthesia/parts';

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
 * The frame of a screen of the record: safe area, the Beta line with the way in to the
 * emergency manual beside it, then the screen. With the feature off it draws only a sentence
 * and a way back (no manual either), and its children (and so their queries) are never mounted. `children` is a function for that reason: a screen left open when an admin
 * switches the feature off stops reading the record at once.
 */
export const AnesthesiaScreen: React.FC<{ children: () => React.ReactNode; onBack: () => void }> = ({ children, onBack }) => {
  const colors = useThemeColors();
  const { enabled } = useAnesthesiaFeature();
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'left', 'right', 'bottom']}>
      {enabled ? (
        <>
          <View style={[styles.top, { backgroundColor: colors.surfaceTertiary, borderBottomColor: colors.borderDark }]}>
            <BetaLine style={styles.beta} />
            <EmergencyManualEntry />
          </View>
          {children()}
        </>
      ) : (
        <View style={styles.off} testID="anesthesia-feature-off">
          <Text style={[styles.offText, { color: colors.text }]}>{FEATURE_OFF_SCREEN}</Text>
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
  // The Beta line keeps its place at the very top; the manual's button stands beside it.
  top: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderBottomWidth: 1,
  },
  // The row draws the line under both; the Beta line keeps its own colours and words.
  beta: {
    flex: 1,
    justifyContent: 'center',
    borderBottomWidth: 0,
  },
  off: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.base,
    justifyContent: 'center',
  },
  offText: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    textAlign: 'center',
  },
});
