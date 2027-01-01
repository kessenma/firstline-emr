// apps/mobile/src/components/patient-chart/anesthesia/ChecklistPanel.tsx
// A checklist pause (plan D17): the items of one of the three pauses as ticks, an info button
// that opens a sheet explaining the checklist, and Save, which puts the pause on the record
// with its time.
//
// The items are WHO's questions, laid out as three timed steps on a phone. That makes ours an
// adaptation: no WHO logo anywhere, and the info sheet carries WHO's credit line exactly
// (@firstline/shared/anesthesia checklist.ts, plan F23).
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Check, Info } from 'lucide-react-native';
import { BottomSheet } from '../../BottomSheet';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import {
  CHECKLIST_CREDIT,
  CHECKLIST_INFO,
  DONE,
  pauseByKey,
  pauseSummary,
  setAnswer,
} from '@firstline/shared/anesthesia';
import { backTimed } from '@firstline/shared/anesthesia';
import type { PauseKey } from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { recordWord, screenReader } from '../../../utils/anesthesia/reader';
import { BigButton, ChoiceChips, Notes, Panel, TimeChoice } from './parts';

/** The sheet behind the info button: two short paragraphs and WHO's credit line. */
export const ChecklistInfoSheet: React.FC<{ visible: boolean; onClose: () => void }> = ({ visible, onClose }) => {
  const colors = useThemeColors();
  return (
    <BottomSheet visible={visible} onClose={onClose} title="About the checklist" snapPoint={60} showHandle showCloseButton>
      <View style={styles.info} testID="anesthesia-checklist-info">
        {CHECKLIST_INFO.map((paragraph) => (
          <Text key={paragraph} style={[styles.infoText, { color: colors.text }]}>
            {recordWord(paragraph)}
          </Text>
        ))}
        <Text style={[styles.credit, { color: colors.textSecondary }]} testID="anesthesia-checklist-credit">
          {CHECKLIST_CREDIT}
        </Text>
      </View>
    </BottomSheet>
  );
};

export const ChecklistPanel: React.FC<{
  pauseKey: PauseKey;
  nowMs: number;
  /** Minutes ago chosen with Earlier… on the NEXT button, if any. */
  initialMinutesAgo?: number;
  onClose: () => void;
  onSave: (answers: Record<string, string>, happenedAtMs: number) => Promise<void>;
}> = ({ pauseKey, nowMs, initialMinutesAgo = 0, onClose, onSave }) => {
  const colors = useThemeColors();
  const pause = pauseByKey(pauseKey);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [minutesAgo, setMinutesAgo] = useState(initialMinutesAgo);
  const [showInfo, setShowInfo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(answers, backTimed(nowMs, minutesAgo));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the pause.");
      setSaving(false);
    }
  };

  return (
    <>
      <Panel
        title={recordWord(pause.title)}
        onClose={onClose}
        testID="anesthesia-checklist-panel"
        accessory={
          <TouchableOpacity
            onPress={() => setShowInfo(true)}
            style={[styles.infoButton, { borderColor: colors.borderStrong }]}
            accessibilityRole="button"
            accessibilityLabel="About the checklist"
            testID="anesthesia-checklist-info-button"
          >
            <Info size={24} color={colors.text} />
          </TouchableOpacity>
        }
        footer={
          <BigButton
            label={saving ? t('Saving…') : t('Save pause ({summary})', { summary: pauseSummary(pause, answers, screenReader()) })}
            onPress={() => void save()}
            disabled={saving}
            testID="anesthesia-save-checklist"
          />
        }
      >
        <Text style={[styles.when, { color: colors.text }]}>{recordWord(pause.when)}</Text>
        <Text style={[styles.who, { color: colors.textSecondary }]}>{recordWord(pause.who)}</Text>

        {pause.items.map((item) => {
          const answer = answers[item.key];
          if (item.answers) {
            return (
              <View key={item.key} style={[styles.item, { borderColor: colors.border }]}>
                <Text style={[styles.itemText, { color: colors.text }]}>{recordWord(item.text)}</Text>
                {/* The answer that is saved is the list's own English; only its label is drawn in the language. */}
                <ChoiceChips
                  labelPrefix={recordWord(item.text)}
                  options={item.answers.map((a) => ({ value: a, label: recordWord(a) }))}
                  value={answer ?? ''}
                  onChange={(a) => setAnswers((prev) => setAnswer(prev, item.key, a))}
                />
              </View>
            );
          }
          const ticked = answer === DONE;
          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => setAnswers((prev) => setAnswer(prev, item.key, DONE))}
              style={[styles.item, styles.tickRow, { borderColor: colors.border }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: ticked }}
              accessibilityLabel={recordWord(item.text)}
            >
              <View
                style={[
                  styles.tickBox,
                  { borderColor: colors.text, backgroundColor: ticked ? colors.text : 'transparent' },
                ]}
              >
                {ticked ? <Check size={24} color={colors.background} /> : null}
              </View>
              <Text style={[styles.itemText, styles.tickText, { color: colors.text }]}>{recordWord(item.text)}</Text>
            </TouchableOpacity>
          );
        })}

        <Notes lines={error ? [error] : []} tone="error" />
        <TimeChoice minutesAgo={minutesAgo} onChange={setMinutesAgo} nowMs={nowMs} />
      </Panel>
      <ChecklistInfoSheet visible={showInfo} onClose={() => setShowInfo(false)} />
    </>
  );
};

const styles = StyleSheet.create({
  when: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.semibold,
    marginTop: spacing.md,
  },
  who: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    marginBottom: spacing.sm,
  },
  item: {
    borderTopWidth: 1,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  tickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
  },
  tickBox: {
    width: 36,
    height: 36,
    borderWidth: 2,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemText: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
  },
  tickText: {
    flex: 1,
  },
  infoButton: {
    width: 48,
    height: 48,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  infoText: {
    fontSize: typography.fontSize.md,
    lineHeight: typography.fontSize.md * typography.lineHeight.normal,
  },
  credit: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
  },
});
