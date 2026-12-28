// apps/mobile/src/components/patient-chart/ChartNotOnPhoneNotice.tsx
//
// What the chart screen shows instead of the chart when the phone doesn't hold it
// (utils/chartOnPhone.ts): on its way, not here, or no longer allowed (then the screen goes
// back by itself after a moment).
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ShieldOff } from 'lucide-react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, borderRadius } from '../../utils/theme';
import {
  CHART_ARRIVING_MESSAGE,
  CHART_GONE_MESSAGE,
  CHART_NOT_HERE_MESSAGE,
  type ChartOnPhone,
} from '../../utils/chartOnPhone';
import { typeStyles } from '../../theme/typography';

export function ChartNotOnPhoneNotice({
  state,
  onBack,
}: {
  state: Exclude<ChartOnPhone, 'here' | 'checking'>;
  onBack: () => void;
}) {
  const colors = useThemeColors();
  const message =
    state === 'gone' ? CHART_GONE_MESSAGE : state === 'arriving' ? CHART_ARRIVING_MESSAGE : CHART_NOT_HERE_MESSAGE;
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={styles.body} testID={`chart-not-on-phone-${state}`} accessibilityLiveRegion="polite">
        {state === 'arriving' ? (
          <ActivityIndicator size="large" color={colors.primary} />
        ) : (
          <ShieldOff size={32} color={colors.textSecondary} />
        )}
        <Text
          accessibilityRole={state === 'gone' ? 'alert' : 'text'}
          style={[styles.text, { color: colors.text }]}
        >
          {message}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={onBack}
          style={[styles.back, { borderColor: colors.borderStrong }]}
        >
          <Text style={[styles.backText, { color: colors.text }]}>
            Back
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.lg,
  },
  text: { ...typeStyles.body, textAlign: 'center' },
  back: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
  },
  backText: typeStyles.bodyStrong,
});
