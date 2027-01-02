// Docs: https://docs.firstline.care/clinicians/anesthesia/before/
// apps/mobile/src/components/patient-chart/anesthesia/assessment/FastingTimeField.tsx
// One fasting time of the assessment before anesthesia, picked on the phone's own date and
// time wheels (iOS) or its date and time dialogs (Android), where the web's form has a
// date-and-time field. The picker is the one the app already has
// (@react-native-community/datetimepicker).
//
// What holds here:
//   - The field is empty until a person picks a time and confirms it. Opening the wheels and
//     closing them again keeps nothing.
//   - Nothing is filled in from the clock. The wheels have to stand somewhere when they open:
//     at the time the field holds, or at this phone's time while it is empty. That is a place
//     to turn from, so on iOS Done does nothing until a wheel has been turned. Android's two
//     dialogs each have their own OK, and leaving either one keeps nothing.
//   - A picked time can be cleared again.
//   - What will be kept is read back in words under the field.
//   - A time later than now is not stopped here: as on the web, the form says so when it is
//     saved (the shared reader's sentence).
import React, { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import type { I18n } from '@firstline/shared/i18n';
import { useIsDarkMode } from '../../../../contexts/ThemeContext';
import {
  FASTING_CANCEL,
  FASTING_CHANGE,
  FASTING_CLEAR,
  FASTING_DONE,
  FASTING_PICK,
  FASTING_WHEELS_NOTE,
  dayWithClock,
  fastingParts,
  fastingReadBack,
  pickedInput,
  wheelStart,
} from '../../../../utils/anesthesia/assessment';
import { said } from '../../../../utils/anesthesia/reader';
import { borderRadius, spacing, typography } from '../../../../utils/theme';
import { BigButton, type Colors } from '../parts';

export const FastingTimeField: React.FC<{
  label: string;
  /** What the draft keeps: '' while nothing is recorded, or a day and a clock in this phone's own time ("2026-03-02T22:00"). */
  value: string;
  onChange: (value: string) => void;
  colors: Colors;
  /** Who reads the time read back under the field. */
  reader: I18n;
  testID: string;
}> = ({ label, value, onChange, colors, reader, testID }) => {
  const isDark = useIsDarkMode();
  const [open, setOpen] = useState(false);
  const [wheels, setWheels] = useState<Date>(() => wheelStart(value, 0));
  // iOS: whether a wheel was turned since the sheet opened. Until then Done keeps nothing.
  const [turned, setTurned] = useState(false);
  const parts = fastingParts(value);
  const readBack = fastingReadBack(parts.day, parts.clock, reader);
  const pick = said(value === '' ? FASTING_PICK : FASTING_CHANGE);
  const clear = said(FASTING_CLEAR);
  const cancel = said(FASTING_CANCEL);
  const done = said(FASTING_DONE);

  const openPicker = () => {
    const start = wheelStart(value, Date.now());
    if (Platform.OS === 'android') {
      // Two dialogs, the day and then the clock. Only OK in both keeps a time; Cancel, Back or
      // a tap outside either one keeps nothing.
      DateTimePickerAndroid.open({
        value: start,
        mode: 'date',
        onChange: (dayEvent: DateTimePickerEvent, day?: Date) => {
          if (dayEvent.type !== 'set' || !day) return;
          DateTimePickerAndroid.open({
            value: start,
            mode: 'time',
            onChange: (clockEvent: DateTimePickerEvent, clock?: Date) => {
              if (clockEvent.type !== 'set' || !clock) return;
              onChange(pickedInput(dayWithClock(day, clock)));
            },
          });
        },
      });
      return;
    }
    setWheels(start);
    setTurned(false);
    setOpen(true);
  };

  const close = () => setOpen(false);
  const confirm = () => {
    if (!turned) return;
    onChange(pickedInput(wheels));
    setOpen(false);
  };

  return (
    <View style={styles.field} testID={testID}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      {readBack ? (
        <Text style={[styles.readBack, { color: colors.text }]} testID={`${testID}-read-back`}>
          {readBack}
        </Text>
      ) : null}
      <View style={styles.row}>
        <BigButton label={pick} variant="outline" compact onPress={openPicker} spokenLabel={`${label}: ${pick}`} testID={`${testID}-pick`} />
        {value !== '' ? (
          <BigButton label={clear} variant="outline" compact onPress={() => onChange('')} spokenLabel={`${label}: ${clear}`} testID={`${testID}-clear`} />
        ) : null}
      </View>

      {Platform.OS === 'ios' ? (
        <Modal visible={open} transparent animationType="slide" onRequestClose={close}>
          <Pressable style={styles.overlay} onPress={close} accessible={false} testID={`${testID}-wheels-outside`}>
            {/* A touch on the sheet itself is the sheet's: it does not reach the dimmed part behind, which closes. */}
            <Pressable style={[styles.sheet, { backgroundColor: colors.surface }]} onPress={() => undefined} accessible={false} testID={`${testID}-wheels`}>
              <View style={[styles.sheetHeader, { borderBottomColor: colors.border }]}>
                <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={cancel} hitSlop={8} style={styles.sheetButton} testID={`${testID}-wheels-cancel`}>
                  <Text style={[styles.sheetButtonText, { color: colors.textSecondary }]}>{cancel}</Text>
                </Pressable>
                <Text style={[styles.sheetTitle, { color: colors.text }]} numberOfLines={2}>
                  {label}
                </Text>
                <Pressable
                  onPress={confirm}
                  disabled={!turned}
                  accessibilityRole="button"
                  accessibilityLabel={done}
                  accessibilityState={{ disabled: !turned }}
                  hitSlop={8}
                  style={styles.sheetButton}
                  testID={`${testID}-wheels-done`}
                >
                  <Text style={[styles.sheetButtonText, styles.sheetDone, { color: turned ? colors.primary : colors.textSecondary }, !turned && styles.sheetDoneOff]}>{done}</Text>
                </Pressable>
              </View>
              <Text style={[styles.sheetNote, { color: colors.textSecondary }]}>{said(FASTING_WHEELS_NOTE)}</Text>
              <DateTimePicker
                value={wheels}
                mode="datetime"
                display="spinner"
                themeVariant={isDark ? 'dark' : 'light'}
                textColor={colors.text}
                onChange={(_event: DateTimePickerEvent, picked?: Date) => {
                  if (!picked) return;
                  setWheels(picked);
                  setTurned(true);
                }}
                testID={`${testID}-wheels-picker`}
              />
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
};

const line = (size: number) => Math.round(size * 1.3);

const styles = StyleSheet.create({
  field: {
    gap: spacing.sm,
  },
  label: {
    fontSize: typography.fontSize.md,
    lineHeight: line(typography.fontSize.md),
  },
  readBack: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    paddingBottom: spacing.xl,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  sheetTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  sheetButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  sheetButtonText: {
    fontSize: typography.fontSize.base,
  },
  sheetDone: {
    fontWeight: typography.fontWeight.semibold,
  },
  sheetDoneOff: {
    opacity: 0.5,
  },
  sheetNote: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
    paddingHorizontal: spacing.base,
    paddingTop: spacing.md,
  },
});
