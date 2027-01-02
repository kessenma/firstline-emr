// apps/mobile/src/components/my-cases/TimeControl.tsx
// How times show (Q33), two places: a line in the Day view ("Times: 24-hour clock, mission
// time · Change"), whose choice applies at once and then offers to become the default, and the
// Time display setting in Settings (the default itself). Both use TimePrefsForm.
import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { TIME_FORMATS, TIME_ZONE_MODES, isValidTimeZone } from '@firstline/shared/my-cases';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { CLOCK_WORDS, ZONE_WORDS, deviceZone, prefsWords, TIME_SETTINGS_PLACE, type TimePrefs } from '../../utils/myCases/dayTimes';
import { BodyText, Chips, PanelModal, SectionTitle, SmallButton } from './parts';
import { t } from '@firstline/shared/i18n';

const lh = (n: number) => Math.round(n * 1.25);

/** Clock and zone choices; `onChange` gets every valid choice. */
export const TimePrefsForm: React.FC<{ value: TimePrefs; onChange: (next: TimePrefs) => void; missionZone?: string | null; testID?: string }> = ({
  value,
  onChange,
  missionZone,
  testID,
}) => {
  const colors = useThemeColors();
  const [home, setHome] = useState(value.homeTimeZone ?? '');
  const homeOk = !home.trim() || isValidTimeZone(home.trim());
  return (
    <View style={styles.form} testID={testID}>
      <SectionTitle>Clock</SectionTitle>
      <Chips label="Clock" options={TIME_FORMATS.map((f) => ({ value: f, label: CLOCK_WORDS[f] }))} value={value.timeFormat} onChange={(timeFormat) => onChange({ ...value, timeFormat })} />
      <SectionTitle>Times shown in</SectionTitle>
      <Chips
        label="Times shown in"
        options={TIME_ZONE_MODES.map((m) => ({ value: m, label: ZONE_WORDS[m] }))}
        value={value.timeZoneMode}
        onChange={(timeZoneMode) => onChange({ ...value, timeZoneMode, homeTimeZone: timeZoneMode === 'home' ? value.homeTimeZone : value.homeTimeZone })}
      />
      <BodyText muted>
        {value.timeZoneMode === 'mission'
          ? missionZone
              ? t("The mission's zone ({zone}): the same times the team sees.", { zone: missionZone })
              : t("The mission's zone: the same times the team sees.")
          : value.timeZoneMode === 'device'
            ? t("This phone's zone ({zone}).", { zone: deviceZone() })
            : 'A zone you choose, such as the one you live in.'}
      </BodyText>
      {value.timeZoneMode === 'home' ? (
        <View style={styles.home}>
          <Text style={[styles.label, { color: colors.text }]}>Home time zone</Text>
          <TextInput
            value={home}
            onChangeText={(t) => {
              setHome(t);
              // Taken as typed: a tap on "Show times this way" can come before the keyboard's
              // end of editing (iOS), which left the zone out of what was shown.
              const z = t.trim();
              if (!z || isValidTimeZone(z)) onChange({ ...value, homeTimeZone: z || null });
            }}
            onEndEditing={() => {
              const z = home.trim();
              if (!z || isValidTimeZone(z)) onChange({ ...value, homeTimeZone: z || null });
            }}
            placeholder="e.g. Europe/Berlin"
            placeholderTextColor={colors.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Home time zone"
            style={[styles.input, { color: colors.text, borderColor: homeOk ? colors.borderStrong : colors.destructive, backgroundColor: colors.surface }]}
          />
          {homeOk ? null : <Text style={[styles.small, { color: colors.errorText }]}>Not a time zone name this phone knows.</Text>}
        </View>
      ) : null}
    </View>
  );
};

/** The Day view's line and its panel. Choices apply here at once (useTimePrefs.change). */
export const TimeControl: React.FC<{ prefs: TimePrefs; onChange: (next: TimePrefs) => void; missionZone?: string | null; fromView?: boolean }> = ({
  prefs,
  onChange,
  missionZone,
  fromView,
}) => {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<TimePrefs>(prefs);
  const close = (apply: boolean) => {
    setOpen(false);
    if (apply) onChange(pending);
  };
  return (
    <View style={styles.line}>
      <Text style={[styles.small, styles.grow, { color: colors.textSecondary }]} numberOfLines={2}>
        {fromView ? t('Times: {words} (only here)', { words: prefsWords(prefs) }) : t('Times: {words}', { words: prefsWords(prefs) })}
      </Text>
      <TouchableOpacity
        onPress={() => {
          setPending(prefs);
          setOpen(true);
        }}
        accessibilityRole="button" accessibilityLabel="Change how times show" testID="time-control-open">
        <Text style={[styles.small, styles.link, { color: colors.text }]}>Change</Text>
      </TouchableOpacity>
      <PanelModal visible={open} title="How times show" subtitle={`Your default is in ${TIME_SETTINGS_PLACE}.`} onClose={() => close(false)} testID="time-panel">
        <TimePrefsForm value={pending} onChange={setPending} missionZone={missionZone} />
        <SmallButton label="Show times this way" tone="filled" onPress={() => close(true)} testID="time-panel-done" />
      </PanelModal>
    </View>
  );
};

const styles = StyleSheet.create({
  form: { gap: spacing.sm },
  home: { gap: 4 },
  label: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base), fontWeight: typography.fontWeight.semibold },
  input: { borderWidth: 1, borderRadius: borderRadius.md, paddingHorizontal: spacing.md, minHeight: 44, fontSize: typography.fontSize.md },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  small: { fontSize: typography.fontSize.sm, lineHeight: lh(typography.fontSize.sm) },
  link: { textDecorationLine: 'underline', fontWeight: typography.fontWeight.semibold },
});
