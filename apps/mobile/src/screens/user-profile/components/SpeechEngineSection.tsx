// apps/mobile/src/screens/user-profile/components/SpeechEngineSection.tsx
// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// Profile -> AI Model Downloads -> Voice Dictation: which engine hears dictation, the iPhone's
// beta switch "Use TinyASR for dictation (beta)" (plan D6, off by default), and the TinyASR
// speech pack with download, progress, delete and its credit (board Q7: the pack lives in this
// sheet, next to the other AI models; Q9: also offered in first setup).

import React from 'react';
import { ActivityIndicator, Platform, StyleSheet, Switch, Text, View } from 'react-native';
import { AudioLines, CheckCircle, AlertCircle, Download, Trash2, X } from 'lucide-react-native';
import { Button } from '../../../components/ui/Button';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius } from '../../../utils/theme';
import { typeStyles } from '../../../theme/typography';
import { useSpeechPack } from '../../../hooks/useSpeechPack';
import { useTinyAsrPreference } from '../../../services/speechSettings';
import { useDictationEngineId } from '../../../components/patient-chart/notes/voice-dictation/useSpeechToTextEngine';
import { TinyAsrCreditLine } from '../../../components/speech/TinyAsrCreditLine';
import { TINYASR_PACK_CREDIT } from '../../../utils/speech/tinyAsrCredits';
import { formatMegabytes } from '../../../utils/speech/speechPackFiles';
import { dictationEngineLine, SPEECH_SECTION } from '../../../utils/speech/speechSectionText';

export const SpeechEngineSection: React.FC = () => {
  const colors = useThemeColors();
  const engine = useDictationEngineId();
  const [useTinyAsr, setUseTinyAsr] = useTinyAsrPreference();
  const speech = useSpeechPack();
  const isIos = Platform.OS === 'ios';
  const showPack = !!speech.pack && (!isIos || useTinyAsr);
  const { pack, state } = speech;

  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.text }]}>{SPEECH_SECTION.title}</Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.row}>
          <AudioLines size={18} color={colors.primary} />
          <Text style={[styles.engineLine, { color: colors.text }]}>{dictationEngineLine(engine)}</Text>
        </View>
        {isIos && (
          <View style={[styles.switchRow, { borderTopColor: colors.border }]}>
            <View style={styles.flex}>
              <Text style={[styles.label, { color: colors.text }]}>{SPEECH_SECTION.betaSwitch}</Text>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>{SPEECH_SECTION.betaSwitchHint}</Text>
            </View>
            <Switch
              value={useTinyAsr}
              onValueChange={setUseTinyAsr}
              accessibilityLabel={SPEECH_SECTION.betaSwitch}
              trackColor={{ true: colors.primary, false: colors.border }}
            />
          </View>
        )}
      </View>

      {showPack && pack && (
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: speech.isReady ? colors.success + '40' : colors.border,
            },
          ]}
        >
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text style={[styles.packName, { color: colors.text }]}>
                {SPEECH_SECTION.packName(pack.label)}
              </Text>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>
                {speech.isReady
                  ? SPEECH_SECTION.packReady
                  : state.status === 'unknown'
                    ? SPEECH_SECTION.checking
                    : `${formatMegabytes(speech.downloadBytes)} · ${SPEECH_SECTION.wifiNote}`}
              </Text>
            </View>
            {speech.isReady && <CheckCircle size={20} color={colors.success} />}
            {state.status === 'error' && <AlertCircle size={20} color={colors.error} />}
          </View>

          {speech.isBusy && (
            <View style={styles.progress}>
              <View style={[styles.progressBg, { backgroundColor: colors.border }]}>
                <View
                  style={[
                    styles.progressFill,
                    { backgroundColor: colors.primary, width: `${Math.round(state.progress * 100)}%` },
                  ]}
                />
              </View>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>
                {state.status === 'preparing'
                  ? SPEECH_SECTION.preparing
                  : `${SPEECH_SECTION.downloading} ${Math.round(state.progress * 100)}%`}
              </Text>
            </View>
          )}

          {state.status === 'error' && state.error && (
            <Text style={[styles.caption, { color: colors.error }]}>{state.error}</Text>
          )}

          <View style={styles.actions}>
            {speech.isReady ? (
              <Button
                variant="destructive-quiet"
                size="sm"
                leftIcon={Trash2}
                onPress={speech.remove}
                accessibilityLabel={`${SPEECH_SECTION.delete} ${SPEECH_SECTION.packName(pack.label)}`}
              >
                {SPEECH_SECTION.delete}
              </Button>
            ) : speech.isBusy ? (
              <View style={styles.row}>
                <ActivityIndicator color={colors.primary} size="small" />
                {state.status === 'downloading' && (
                  <Button variant="destructive-quiet" size="sm" leftIcon={X} onPress={speech.cancel}>
                    {SPEECH_SECTION.cancel}
                  </Button>
                )}
              </View>
            ) : (
              state.status !== 'unknown' && (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={Download}
                  onPress={speech.download}
                  accessibilityLabel={`${SPEECH_SECTION.download} ${SPEECH_SECTION.packName(pack.label)}`}
                >
                  {state.status === 'error' ? SPEECH_SECTION.retry : SPEECH_SECTION.download}
                </Button>
              )
            )}
          </View>
          <TinyAsrCreditLine text={TINYASR_PACK_CREDIT} />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  section: { marginBottom: spacing.md },
  sectionTitle: { ...typeStyles.cardTitle, marginBottom: spacing.md },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  engineLine: { ...typeStyles.body, flex: 1 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
  },
  label: { ...typeStyles.label },
  caption: { ...typeStyles.caption },
  packName: { ...typeStyles.bodyStrong },
  progress: { gap: spacing.xs },
  progressBg: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
  actions: { alignItems: 'flex-start' },
});

export default SpeechEngineSection;
