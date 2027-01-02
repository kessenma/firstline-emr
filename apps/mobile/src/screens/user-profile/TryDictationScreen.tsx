// apps/mobile/src/screens/user-profile/TryDictationScreen.tsx
// Try note dictation without a patient: the dictation panel on a screen of the Profile stack
// (navigation/ProfileStackNavigator.tsx), opened from AI model downloads > Voice Dictation.
// It used to be a sheet on top of the downloads sheet, which was hard to close and could open
// and close at once on the first launch. Nothing here is saved: a finished dictation is shown
// in an alert and the panel starts again.
import React, { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { t } from '@firstline/shared/i18n';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useTabBarVisibility } from '../../contexts/TabBarVisibilityContext';
import { VoiceDictationPanel } from '../../components/patient-chart/notes/voice-dictation/VoiceDictationPanel';
import type { DictationResult } from '../../components/patient-chart/notes/voice-dictation/useVoiceDictation';
import { spacing } from '../../utils/theme';
import { typeStyles } from '../../theme/typography';

/** Height of the stack header's bar below the status bar on iPhone. */
const IOS_HEADER_BAR = 44;

/** The text of a try's result alert: one line per dictated field. */
export function dictationTryText(fields: DictationResult): string {
  const lines: string[] = [];
  if (fields.procedureName) lines.push(t('Procedure: {text}', { text: fields.procedureName }));
  if (fields.diagnosis) lines.push(t('Diagnosis: {text}', { text: fields.diagnosis }));
  if (fields.notes) lines.push(t('Notes: {text}', { text: fields.notes }));
  if (fields.plan) lines.push(t('Plan: {text}', { text: fields.plan }));
  return lines.length > 0 ? lines.join('\n\n') : t('No fields were captured.');
}

export default function TryDictationScreen() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  // A new key after each finished try starts the panel again on the Guided tab.
  const [panelKey, setPanelKey] = useState(0);

  // The dictation has its own buttons at the bottom: the tab bar would only cover them.
  const { hideTabBar, showTabBar } = useTabBarVisibility();
  useFocusEffect(
    useCallback(() => {
      hideTabBar('try-dictation');
      return () => showTabBar('try-dictation');
    }, [hideTabBar, showTabBar]),
  );

  const showResult = useCallback((fields: DictationResult) => {
    Alert.alert(t('Test Result'), dictationTryText(fields));
  }, []);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['left', 'right', 'bottom']}
      testID="try-dictation-screen"
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + IOS_HEADER_BAR : 0}
      >
        <View style={styles.body}>
          <Text style={[styles.intro, { color: colors.textSecondary }]}>
            {t('Try all dictation modes without saving to a patient chart.')}
          </Text>
          <VoiceDictationPanel
            key={panelKey}
            onFieldsReady={showResult}
            onSaveDraft={showResult}
            onFinished={() => setPanelKey((key) => key + 1)}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  body: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  intro: {
    ...typeStyles.caption,
    marginBottom: spacing.md,
  },
});
