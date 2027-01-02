// apps/mobile/src/components/patient-chart/notes/voice-dictation/SmartDictationView.tsx
// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// Smart tab: one free-form dictation, sorted into procedure name, diagnosis, notes and plan by the
// on-phone note model (Gemma 4 E2B; board voice-tinyasr Q13). The clinician checks the transcript,
// then the draft fields; nothing reaches the note without their tap. Every failure offers the
// transcript as notes. Steps: useSmartDictation.ts. Restored from the Llama-era tab (removed in
// 7464d7f2) on the new engine.

import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Mic, MicOff } from 'lucide-react-native';
import { Button } from '../../../ui/Button';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing, SHADOW_COLOR } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import type { DictationResult } from './useVoiceDictation';
import { useSmartDictation } from './useSmartDictation';
import { NOTE_MODEL_TEXT, SMART_TEXT, sortedIn } from '../../../../utils/onDeviceLlm/noteModelText';

interface SmartDictationViewProps {
  onFieldsReady: (fields: DictationResult) => void;
  /** Warm the model up when the tab opens (false after the app closed while it loaded). */
  autoLoad: boolean;
  /** The app closed once while the model loaded: say so (board Q20). */
  stoppedOnce: boolean;
}

const FIELD_ORDER: (keyof DictationResult)[] = ['procedureName', 'diagnosis', 'notes', 'plan'];

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const SmartDictationView: React.FC<SmartDictationViewProps> = ({ onFieldsReady, autoLoad, stoppedOnce }) => {
  const colors = useThemeColors();
  const vm = useSmartDictation({ autoLoad });

  const takeTranscriptAsNotes = () => onFieldsReady({ notes: vm.transcript.trim() });

  return (
    <View style={styles.container}>
      {vm.error ? (
        <View style={[styles.banner, { backgroundColor: colors.backgroundSecondary }]}>
          <Text style={[styles.bannerText, { color: colors.error }]}>{vm.error}</Text>
        </View>
      ) : null}
      {stoppedOnce && (vm.step === 'idle' || vm.step === 'reviewing') ? (
        <View style={[styles.banner, { backgroundColor: colors.backgroundSecondary }]}>
          <Text style={[styles.bannerText, { color: colors.textSecondary }]}>{NOTE_MODEL_TEXT.stoppedOnce}</Text>
        </View>
      ) : null}

      {(vm.step === 'idle' || vm.step === 'recording') && (
        <View style={styles.recordingView}>
          <Text style={[styles.phaseLabel, { color: colors.text }]}>{SMART_TEXT.heading}</Text>
          <Text style={[styles.phaseHint, { color: colors.textSecondary }]}>{SMART_TEXT.hint}</Text>
          <View style={styles.micContainer}>
            <TouchableOpacity
              style={[styles.micButton, { backgroundColor: vm.step === 'recording' ? colors.error : colors.primary }]}
              onPress={vm.step === 'recording' ? vm.stopRecording : vm.startRecording}
              disabled={!vm.isSTTReady}
              accessibilityRole="button"
              accessibilityLabel={vm.step === 'recording' ? SMART_TEXT.tapToStop : SMART_TEXT.tapToStart}
              activeOpacity={0.7}
            >
              {vm.step === 'recording' ? (
                <MicOff size={48} color={colors.textInverse} strokeWidth={1.5} />
              ) : (
                <Mic size={48} color={colors.textInverse} strokeWidth={1.5} />
              )}
            </TouchableOpacity>
            {vm.step === 'recording' && (
              <Text style={[styles.durationText, { color: colors.text }]}>{formatDuration(vm.duration)}</Text>
            )}
            <Text style={[styles.micHint, { color: colors.textSecondary }]}>
              {vm.step === 'recording' ? SMART_TEXT.tapToStop : SMART_TEXT.tapToStart}
            </Text>
            {vm.step === 'recording' && vm.partial ? (
              <Text style={[styles.partial, { color: colors.textSecondary }]} numberOfLines={4}>
                {vm.partial}
              </Text>
            ) : null}
            {vm.step === 'idle' && vm.debugTranscriptAvailable ? (
              <Button variant="ghost" size="sm" onPress={vm.loadDebugTranscript}>
                {SMART_TEXT.debugTranscript}
              </Button>
            ) : null}
          </View>
        </View>
      )}

      {(vm.step === 'reviewing' || vm.step === 'failed') && (
        <View style={styles.reviewView}>
          {vm.step === 'failed' && vm.failure ? (
            <View style={[styles.banner, { backgroundColor: colors.backgroundSecondary }]}>
              <Text style={[styles.bannerText, { color: colors.text }]}>{vm.failure}</Text>
            </View>
          ) : null}
          <Text style={[styles.reviewLabel, { color: colors.text }]}>{SMART_TEXT.transcript}</Text>
          <Text style={[styles.reviewHint, { color: colors.textSecondary }]}>{SMART_TEXT.transcriptHint}</Text>
          <ScrollView
            style={[styles.transcriptScroll, { borderColor: colors.border }]}
            contentContainerStyle={styles.transcriptScrollContent}
          >
            <TextInput
              style={[styles.transcriptInput, { color: colors.text }]}
              value={vm.transcript}
              onChangeText={vm.setTranscript}
              multiline
              textAlignVertical="top"
              accessibilityLabel={SMART_TEXT.transcript}
            />
          </ScrollView>
          <View style={styles.actions}>
            <Button variant="primary" onPress={vm.sort} disabled={!vm.transcript.trim()}>
              {vm.step === 'failed' ? SMART_TEXT.tryAgain : SMART_TEXT.sort}
            </Button>
            <Button variant="outline" onPress={takeTranscriptAsNotes} disabled={!vm.transcript.trim()}>
              {SMART_TEXT.useAsNotes}
            </Button>
          </View>
        </View>
      )}

      {(vm.step === 'loading' || vm.step === 'sorting') && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.text }]}>
            {vm.step === 'loading' ? SMART_TEXT.loading : SMART_TEXT.sorting}
          </Text>
          {vm.step === 'loading' ? (
            <Text style={[styles.loadingSubtext, { color: colors.textSecondary }]}>{SMART_TEXT.loadingFirst}</Text>
          ) : null}
        </View>
      )}

      {vm.step === 'draft' && (
        <ScrollView style={styles.draftScroll} contentContainerStyle={styles.draftContent}>
          <Text style={[styles.reviewLabel, { color: colors.text }]}>{SMART_TEXT.draftHeading}</Text>
          <Text style={[styles.reviewHint, { color: colors.textSecondary }]}>{SMART_TEXT.draftHint}</Text>
          {vm.sortedMs !== null ? (
            <Text style={[styles.reviewHint, { color: colors.textSecondary }]}>{sortedIn(vm.sortedMs)}</Text>
          ) : null}
          {FIELD_ORDER.map((field) => (
            <View key={field} style={styles.fieldBlock}>
              <Text style={[styles.fieldLabel, { color: colors.text }]}>{SMART_TEXT.fields[field]}</Text>
              <TextInput
                style={[styles.fieldInput, { color: colors.text, borderColor: colors.border }]}
                value={vm.draft[field] ?? ''}
                onChangeText={(value) => vm.setDraftField(field, value)}
                multiline
                textAlignVertical="top"
                accessibilityLabel={SMART_TEXT.fields[field]}
              />
            </View>
          ))}
          <View style={styles.actions}>
            <Button variant="primary" onPress={() => onFieldsReady(vm.draft)}>
              {SMART_TEXT.useFields}
            </Button>
            <Button variant="outline" onPress={takeTranscriptAsNotes}>
              {SMART_TEXT.useTranscriptInstead}
            </Button>
          </View>
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    gap: spacing.md,
  },
  banner: {
    padding: spacing.sm,
    borderRadius: borderRadius.md,
  },
  bannerText: {
    ...typeStyles.caption,
    textAlign: 'center',
  },
  recordingView: {
    flex: 1,
    gap: spacing.md,
  },
  phaseLabel: {
    ...typeStyles.sectionTitle,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  phaseHint: {
    ...typeStyles.caption,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
  },
  micContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.md,
  },
  micButton: {
    width: 120,
    height: 120,
    borderRadius: 60,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
    shadowColor: SHADOW_COLOR,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  durationText: {
    ...typeStyles.sectionTitle,
    fontVariant: ['tabular-nums'],
  },
  micHint: {
    ...typeStyles.caption,
  },
  partial: {
    ...typeStyles.caption,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
  },
  reviewView: {
    flex: 1,
    gap: spacing.sm,
  },
  reviewLabel: {
    ...typeStyles.sectionTitle,
  },
  reviewHint: {
    ...typeStyles.caption,
  },
  transcriptScroll: {
    flex: 1,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    minHeight: 150,
  },
  transcriptScrollContent: {
    padding: spacing.md,
  },
  transcriptInput: {
    ...typeStyles.body,
    minHeight: 150,
  },
  actions: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.md,
  },
  loadingText: {
    ...typeStyles.body,
  },
  loadingSubtext: {
    ...typeStyles.caption,
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
  },
  draftScroll: {
    flex: 1,
  },
  draftContent: {
    gap: spacing.sm,
  },
  fieldBlock: {
    gap: spacing.xs,
  },
  fieldLabel: {
    ...typeStyles.label,
  },
  fieldInput: {
    ...typeStyles.body,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    minHeight: 60,
  },
});
