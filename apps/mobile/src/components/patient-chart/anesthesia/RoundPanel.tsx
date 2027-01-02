// apps/mobile/src/components/patient-chart/anesthesia/RoundPanel.tsx
// The round: one screen, a number pad, pulse, systolic/diastolic, SpO2, then what the case's
// monitors add, and in a surgeon-led case "Responds to voice?" (plan D6).
//
// Every number is typed. The last reading shows as a grey hint beside its field, never inside
// it, and there is no "same as last" button. A value outside the usual range gets a gentle
// "Check this value" note, exactly as the vitals form does, and still saves.
//
// The pad stays fixed at the bottom so it never scrolls out of reach; the fields sit above it,
// two to a row (one to a row at large text sizes).
//
// Why a round did not save shows right above the fields, and the body scrolls there when it
// appears (as on the dose and fluid forms): on a small phone or with many monitors the end of
// the body, where it used to be, is out of sight behind the pad.
import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import { stacksAtFontScale } from '../../../utils/textScale';
import { backTimed } from '@firstline/shared/anesthesia';
import { latest } from '@firstline/shared/anesthesia';
import {
  asksRespondsToVoice,
  emptyRoundDraft,
  pressPad,
  readRound,
  roundFields,
  roundHints,
  roundWarnings,
  type PadKey,
  type RoundDraft,
  type RoundValues,
} from '@firstline/shared/anesthesia';
import type { AnesCase, CaseRecord, RoundField, RoundNumberKey } from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { formatAmount } from '@firstline/shared/anesthesia';
import { shown } from '../../../i18n/words';
import { keepsLtr } from '../../../i18n/neverMirrors';
import { strictText } from '../../../i18n/typedNumbers';
import { recordWord, screenReader } from '../../../utils/anesthesia/reader';
import { BigButton, ChoiceChips, Keypad, Notes, Panel, SectionLabel, TimeChoice } from './parts';

export const RoundPanel: React.FC<{
  anesCase: AnesCase;
  record: CaseRecord;
  nowMs: number;
  /**
   * The fields to offer instead of the ones the case's equipment gives (a short case is not
   * asked about equipment, so it offers every field). Left out: as the case says.
   */
  fieldsOffered?: readonly RoundField[] | null;
  onClose: () => void;
  onSave: (values: RoundValues, happenedAtMs: number) => Promise<void>;
}> = ({ anesCase, record, nowMs, fieldsOffered = null, onClose, onSave }) => {
  const colors = useThemeColors();
  const stacked = stacksAtFontScale(useWindowDimensions().fontScale);
  // A field's name is drawn in the screen's language; its key, which is what is saved, stays.
  const fields = useMemo(
    () => (fieldsOffered ?? roundFields(anesCase.monitors)).map((f) => ({ ...f, label: shown(f.label) })),
    [anesCase.monitors, fieldsOffered],
  );
  const askVoice = asksRespondsToVoice(anesCase.staffingMode);
  const hints = useMemo(() => roundHints(latest(record.readings)), [record.readings]);
  const lastRound = useMemo(() => latest(record.readings), [record.readings]);
  /** The grey hint beside a field, "last 120", in the screen's language. `hints` says which fields have one. */
  const hintFor = (key: RoundNumberKey) => {
    const value = lastRound?.[key];
    return hints[key] && value !== null && value !== undefined ? t('last {value}', { value: formatAmount(value) }) : null;
  };
  const [draft, setDraft] = useState<RoundDraft>(emptyRoundDraft);
  const [activeKey, setActiveKey] = useState<RoundNumberKey>(fields[0].key);
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Where each field sits in the scrolling body, so "Next field" can bring it into view when
  // the fields don't all fit above the pad (many monitors, or large text).
  const scrollRef = useRef<ScrollView>(null);
  const fieldsTop = useRef(0);
  const fieldTops = useRef<Partial<Record<RoundNumberKey, number>>>({});
  /** Where the reason for a refused save shows: brought into sight when it appears. */
  const refusal = useRef<View>(null);
  const activate = (key: RoundNumberKey) => {
    setActiveKey(key);
    const top = fieldTops.current[key];
    if (top !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, fieldsTop.current + top - 8), animated: true });
  };

  const activeField = fields.find((f) => f.key === activeKey) ?? fields[0];
  const warnings = roundWarnings(draft, fields, screenReader());

  const press = (key: PadKey) => {
    setError(null);
    setDraft((d) => ({ ...d, [activeField.key]: pressPad(d[activeField.key], key, activeField.decimals) }));
  };

  const nextField = () => {
    const i = fields.findIndex((f) => f.key === activeField.key);
    activate(fields[(i + 1) % fields.length].key);
  };

  const save = async () => {
    // Each typed number read strictly first (i18n/typedNumbers.ts): `36.500` is refused as
    // 36.5 or 36500, not read as 36.5.
    const plain = { ...draft };
    for (const f of fields) {
      const typed = strictText(f.label, draft[f.key]);
      if (!typed.ok) {
        setError(typed.error);
        return;
      }
      plain[f.key] = typed.text;
    }
    const read = readRound(plain, fields, askVoice, screenReader());
    if (!read.ok) {
      setError(read.error);
      return;
    }
    setSaving(true);
    try {
      await onSave(read.values, backTimed(nowMs, minutesAgo));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the round.");
      setSaving(false);
    }
  };

  return (
    <Panel
      title="Round"
      onClose={onClose}
      scrollRef={scrollRef}
      typingRef={refusal}
      typingError={error}
      footerHoldsPad
      testID="anesthesia-round-panel"
      footer={
        <>
          <Keypad onKey={press} decimals={activeField.decimals} compact />
          <View style={styles.footerRow}>
            <BigButton label="Next field" variant="outline" onPress={nextField} style={styles.footerButton} />
            <BigButton
              label={saving ? 'Saving…' : 'Save round'}
              onPress={() => void save()}
              disabled={saving}
              style={styles.footerButton}
              testID="anesthesia-save-round"
            />
          </View>
        </>
      }
    >
      {/* Why it did not save, right above the fields: the body scrolls here when it appears. */}
      <View ref={refusal} collapsable={false}>
        <Notes lines={error ? [error] : []} tone="error" testID="anesthesia-round-refused" />
      </View>
      <View style={styles.fields} onLayout={(e) => (fieldsTop.current = e.nativeEvent.layout.y)}>
        {fields.map((f) => {
          const isActive = f.key === activeField.key;
          return (
            <TouchableOpacity
              key={f.key}
              onPress={() => setActiveKey(f.key)}
              onLayout={(e) => (fieldTops.current[f.key] = e.nativeEvent.layout.y)}
              style={[
                styles.field,
                stacked && styles.fieldStacked,
                { borderColor: isActive ? colors.text : colors.borderDark, backgroundColor: colors.surface },
                isActive && styles.fieldActive,
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={`${f.label} field`}
              accessibilityValue={{ text: draft[f.key] || 'empty' }}
            >
              <View style={styles.fieldTop}>
                <Text style={[styles.fieldLabel, { color: colors.text }]}>{f.label}</Text>
                {hints[f.key] ? (
                  // A hint only: grey, beside the field, never a value in it (plan D6).
                  <Text style={[styles.fieldHint, { color: colors.textSecondary }]}>{hintFor(f.key)}</Text>
                ) : null}
              </View>
              <View style={[styles.fieldRight, keepsLtr()]}>
                <Text style={[styles.fieldValue, { color: colors.text }]} testID={`anesthesia-round-${f.key}`}>
                  {draft[f.key] || (isActive ? '_' : '')}
                </Text>
                <Text style={[styles.fieldUnit, { color: colors.textSecondary }]}>{f.unit}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {askVoice ? (
        <>
          <SectionLabel>Responds to voice?</SectionLabel>
          <ChoiceChips
            labelPrefix="Responds to voice"
            options={[
              { value: 'yes', label: recordWord('Yes') },
              { value: 'no', label: recordWord('No') },
            ]}
            value={draft.respondsToVoice}
            onChange={(v) => setDraft((d) => ({ ...d, respondsToVoice: d.respondsToVoice === v ? null : v }))}
          />
        </>
      ) : null}

      <Notes lines={warnings} testID="anesthesia-round-warnings" />
      {warnings.length > 0 ? (
        <Text style={[styles.stillSaves, { color: colors.textSecondary }]}>The round saves as typed.</Text>
      ) : null}

      <TimeChoice minutesAgo={minutesAgo} onChange={setMinutesAgo} nowMs={nowMs} />
    </Panel>
  );
};

const styles = StyleSheet.create({
  fields: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  field: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    minHeight: 64,
    flexGrow: 1,
    flexBasis: '46%',
    justifyContent: 'center',
  },
  fieldStacked: {
    flexBasis: '100%',
  },
  fieldActive: {
    borderWidth: 2.5,
  },
  fieldTop: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: spacing.sm,
  },
  fieldLabel: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
  },
  fieldRight: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'flex-end',
    gap: spacing.xs,
  },
  fieldValue: {
    fontSize: typography.fontSize.xxl,
    fontWeight: typography.fontWeight.bold,
    fontVariant: ['tabular-nums'],
    minWidth: 48,
    textAlign: 'right',
  },
  fieldUnit: {
    fontSize: typography.fontSize.base,
  },
  fieldHint: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontStyle: 'italic',
  },
  footerRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  footerButton: {
    flex: 1,
  },
  stillSaves: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    marginTop: spacing.xs,
  },
});
