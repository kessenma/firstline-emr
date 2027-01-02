// apps/mobile/src/components/my-cases/CalendarBar.tsx
// One control on My cases and the Theatre list (Q32): Month · Week · Day, with Today as a button
// that jumps back and Mission as a quick jump that shows the mission's dates. ‹ › step by the
// view's size; the title says what is shown.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, typography } from '../../utils/theme';
import { CALENDAR_VIEWS, rangeTitle, stepView, type CalendarView, type MissionDates } from '../../utils/myCases/calendar';
import { Chips, SmallButton } from './parts';
import { t } from '@firstline/shared/i18n';

const lh = (n: number) => Math.round(n * 1.25);

export const CalendarBar: React.FC<{
  view: CalendarView;
  day: string;
  today: string;
  mission?: MissionDates | null;
  onChange: (view: CalendarView, day: string) => void;
  testID?: string;
}> = ({ view, day, today, mission, onChange, testID }) => {
  const colors = useThemeColors();
  const chipValue = view === 'mission' ? 'week' : view;
  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.row}>
        <Chips label="View" options={CALENDAR_VIEWS} value={chipValue} onChange={(v) => onChange(v, day)} style={styles.grow} />
        <SmallButton label="Mission" tone={view === 'mission' ? 'filled' : 'plain'} onPress={() => onChange('mission', day)} testID={testID ? `${testID}-mission` : undefined} />
      </View>
      <View style={styles.row}>
        <SmallButton label="‹" disabled={view === 'mission'} onPress={() => onChange(view, stepView(view, day, -1))} testID={testID ? `${testID}-back` : undefined} />
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1} accessibilityRole="header">
          {view === 'mission' ? t('Mission · {range}', { range: rangeTitle('mission', day, today, mission) }) : rangeTitle(view, day, today, mission)}
        </Text>
        <SmallButton label="›" disabled={view === 'mission'} onPress={() => onChange(view, stepView(view, day, 1))} testID={testID ? `${testID}-next` : undefined} />
        <SmallButton label="Today" disabled={day === today && view !== 'mission'} onPress={() => onChange(view === 'mission' ? 'day' : view, today)} testID={testID ? `${testID}-today` : undefined} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  grow: { flex: 1 },
  title: { flex: 1, textAlign: 'center', fontSize: typography.fontSize.md, lineHeight: lh(typography.fontSize.md), fontWeight: typography.fontWeight.semibold },
});
