// apps/mobile/src/screens/user-profile/components/NoteModelSection.tsx
// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// Model downloads -> "Note sorting": the on-phone note model (Gemma 4 E2B, 2.5 GB) behind the
// dictation's Smart tab. What the row says comes from the phone's memory (board voice-tinyasr
// Q17): 6 GB and up Recommended; 4-5 GB "Too big for this phone" with Try anyway after a memory
// warning; under 4 GB not shown. After the app closed twice in a row while it loaded: not
// recommended, Turn on anyway (Q20). Rules: utils/onDeviceLlm/noteModelAdvice.ts.

import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { CheckCircle, Download, ListChecks, Trash2, X } from 'lucide-react-native';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../utils/theme';
import { typeStyles } from '../../../theme/typography';
import { useNoteModel } from '../../../hooks/useNoteModel';
import {
  NOTE_MODEL_TEXT,
  diskShortLine,
  memoryWarningBody,
  noteModelRowLine,
} from '../../../utils/onDeviceLlm/noteModelText';
import { TinyAsrCreditLine } from '../../../components/speech/TinyAsrCreditLine';

export const NoteModelSection: React.FC = () => {
  const colors = useThemeColors();
  const { advice, state, download, cancel, remove, confirmMemory, confirmAfterStops } = useNoteModel();
  const [removing, setRemoving] = useState(false);

  if (!advice || advice.tag === 'hidden') return null;

  const busy = state.status === 'downloading' || state.status === 'checking';
  const diskLine = diskShortLine(advice, state.facts?.freeDiskBytes ?? null);

  const askMemory = () =>
    Alert.alert(NOTE_MODEL_TEXT.memoryWarningTitle, memoryWarningBody(advice), [
      { text: NOTE_MODEL_TEXT.cancel, style: 'cancel' },
      { text: NOTE_MODEL_TEXT.tryAnyway, onPress: confirmMemory },
    ]);

  const askAfterStops = () =>
    Alert.alert(NOTE_MODEL_TEXT.afterStopsTitle, NOTE_MODEL_TEXT.afterStopsBody, [
      { text: NOTE_MODEL_TEXT.cancel, style: 'cancel' },
      { text: NOTE_MODEL_TEXT.turnOnAnyway, onPress: confirmAfterStops },
    ]);

  const askDelete = () =>
    Alert.alert(NOTE_MODEL_TEXT.deleteTitle, NOTE_MODEL_TEXT.deleteBody, [
      { text: NOTE_MODEL_TEXT.cancel, style: 'cancel' },
      {
        text: NOTE_MODEL_TEXT.delete,
        style: 'destructive',
        onPress: () => {
          setRemoving(true);
          void remove().finally(() => setRemoving(false));
        },
      },
    ]);

  let action: React.ReactNode;
  if (advice.needsConfirm === 'memory_warning') {
    action = (
      <Button variant="outline" size="sm" onPress={askMemory}>
        {NOTE_MODEL_TEXT.tryAnyway}
      </Button>
    );
  } else if (advice.needsConfirm === 'after_stops') {
    action = (
      <Button variant="outline" size="sm" onPress={askAfterStops}>
        {NOTE_MODEL_TEXT.turnOnAnyway}
      </Button>
    );
  } else if (state.status === 'ready') {
    action = (
      <Button variant="destructive-quiet" size="sm" leftIcon={Trash2} onPress={askDelete} loading={removing}>
        {NOTE_MODEL_TEXT.delete}
      </Button>
    );
  } else if (busy) {
    action = (
      <View style={styles.downloadingRow}>
        <ActivityIndicator color={colors.primary} size="small" />
        {state.status === 'downloading' ? (
          <Button variant="destructive-quiet" size="sm" leftIcon={X} onPress={cancel}>
            {NOTE_MODEL_TEXT.cancel}
          </Button>
        ) : null}
      </View>
    );
  } else {
    action = (
      <Button variant="primary" size="sm" leftIcon={Download} onPress={download} disabled={!!diskLine}>
        {state.error ? NOTE_MODEL_TEXT.retry : NOTE_MODEL_TEXT.download}
      </Button>
    );
  }

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: state.status === 'ready' ? colors.success : colors.border },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <ListChecks size={18} color={colors.primary} />
          <View style={styles.info}>
            <View style={styles.titleRow}>
              <Text style={[styles.name, { color: colors.text }]}>{NOTE_MODEL_TEXT.title}</Text>
              {advice.tag === 'recommended' ? <Badge variant="success">{NOTE_MODEL_TEXT.recommended}</Badge> : null}
              {advice.tag === 'too_big' ? <Badge variant="warning">{NOTE_MODEL_TEXT.tooBig}</Badge> : null}
              {advice.tag === 'not_recommended' ? (
                <Badge variant="warning">{NOTE_MODEL_TEXT.notRecommended}</Badge>
              ) : null}
            </View>
            <Text style={[styles.caption, { color: colors.textSecondary }]}>
              {state.status === 'ready'
                ? advice.tag === 'recommended'
                  ? NOTE_MODEL_TEXT.downloaded
                  : `${NOTE_MODEL_TEXT.downloaded}. ${noteModelRowLine(advice)}`
                : noteModelRowLine(advice)}
            </Text>
          </View>
        </View>
        {state.status === 'ready' ? <CheckCircle size={20} color={colors.success} /> : null}
      </View>

      <Text style={[styles.body, { color: colors.textSecondary }]}>{NOTE_MODEL_TEXT.what}</Text>

      {advice.stops === 1 ? (
        <Text style={[styles.caption, { color: colors.warning }]}>{NOTE_MODEL_TEXT.stoppedOnce}</Text>
      ) : null}

      {state.status === 'downloading' ? (
        <View style={styles.progressSection}>
          <View style={[styles.progressBarBg, { backgroundColor: colors.border }]}>
            <View
              style={[
                styles.progressBarFill,
                { backgroundColor: colors.primary, width: `${Math.round(state.progress * 100)}%` },
              ]}
            />
          </View>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>
            Downloading... {Math.round(state.progress * 100)}%
          </Text>
        </View>
      ) : null}
      {state.status === 'checking' ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>{NOTE_MODEL_TEXT.checking}</Text>
      ) : null}
      {state.error && !busy ? <Text style={[styles.caption, { color: colors.error }]}>{state.error}</Text> : null}
      {diskLine && state.status !== 'ready' ? (
        <Text style={[styles.caption, { color: colors.warning }]}>{diskLine}</Text>
      ) : null}

      <View style={styles.actions}>{action}</View>
      <TinyAsrCreditLine text={NOTE_MODEL_TEXT.credit} />
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  info: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  name: {
    ...typeStyles.bodyStrong,
  },
  body: {
    ...typeStyles.body,
  },
  caption: {
    ...typeStyles.caption,
  },
  progressSection: {
    gap: spacing.xs,
  },
  progressBarBg: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  actions: {
    alignItems: 'flex-start',
  },
  downloadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
});

export default NoteModelSection;
