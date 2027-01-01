// apps/mobile/src/components/my-cases/DayTimeline.tsx
// The Day view's picture (Q33): rooms side by side (scroll sideways for more), cases drawn as
// blocks down an hour scale from the mission's day start, by their planned minutes, marked
// "about 09:30" in the person's time display. Standby and cancelled cases are left out (the
// list under it has them). Each room's header shows its team's faces (Q31, Q37).
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { SYSTEM_MONO_FAMILY } from '../../theme/typography';
import { clockToMinutes, hourColumnWidth, roomSlots, showTime, type TimePrefs } from '../../utils/myCases/dayTimes';
import { caseStack, type FacePerson, type ImageOf } from '../../utils/myCases/faces';
import type { CaseItem } from '../../utils/myCases/list';
import { FaceRow, FaceStack } from './Faces';
import { t as tr } from '@firstline/shared/i18n';

const lh = (n: number) => Math.round(n * 1.25);
const PX_PER_MIN = 1.1;
const COL = 168;

export interface TimelineRoom {
  room: string | null;
  items: CaseItem[];
  team: FacePerson[];
}

export const DayTimeline: React.FC<{
  day: string;
  rooms: readonly TimelineRoom[];
  dayStart: string;
  dayEnd: string;
  missionZone: string | null;
  prefs: TimePrefs;
  imageOf?: ImageOf;
  onPressCase?: (item: CaseItem) => void;
  highlight?: (item: CaseItem) => boolean;
}> = ({ day, rooms, dayStart, dayEnd, missionZone, prefs, imageOf, onPressCase, highlight }) => {
  const colors = useThemeColors();
  const { width, fontScale } = useWindowDimensions();
  const start = clockToMinutes(dayStart) ?? 480;
  const slotsByRoom = rooms.map((r) => roomSlots(r.items.filter((i) => !i.standby && !i.cancelledAt), dayStart));
  const lastEnd = Math.max(clockToMinutes(dayEnd) ?? start + 480, ...slotsByRoom.flatMap((m) => [...m.values()].map((s) => s.end)));
  const end = Math.ceil(lastEnd / 60) * 60;
  const hours: number[] = [];
  for (let h = Math.floor(start / 60) * 60; h <= end; h += 60) hours.push(h);
  const height = (end - start) * PX_PER_MIN + 8;
  const label = (m: number) => showTime(day, m, { missionZone, prefs }).text;
  const hourLabels = hours.map((h) => (h >= start ? label(h) : ''));
  // Larger text (iOS Dynamic Type, Android font size) widens the labels too.
  const hoursW = hourColumnWidth(hourLabels, typography.fontSize.xs * Math.max(1, fontScale));
  // One or two rooms fill the screen; more scroll sideways at the narrowest readable width.
  const col = Math.max(COL, Math.floor((width - spacing.md * 2 - hoursW) / Math.max(1, rooms.length)));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={styles.scroll} testID="day-timeline">
      <View>
        <View style={[styles.headRow]}>
          <View style={{ width: hoursW }} />
          {rooms.map((r) => (
            <View key={r.room ?? 'none'} style={[styles.head, { width: col, borderColor: colors.border }]}>
              <Text style={[styles.room, { color: colors.text }]} numberOfLines={1}>
                {r.room ?? 'No room yet'}
              </Text>
              <FaceRow people={r.team} max={3} size={20} label={r.team.length ? tr('{room} team: {names}', { room: r.room ?? tr('No room'), names: r.team.map((p) => p.name).join(', ') }) : ''} />
            </View>
          ))}
        </View>
        <View style={[styles.body, { height }]}>
          <View style={{ width: hoursW }}>
            {hours.map((h, n) => (
              <Text key={h} numberOfLines={1} style={[styles.hour, { top: (h - start) * PX_PER_MIN - 7, color: colors.textSecondary }]}>
                {hourLabels[n]}
              </Text>
            ))}
          </View>
          {rooms.map((r, ri) => (
            <View key={r.room ?? 'none'} style={[styles.col, { width: col, borderColor: colors.border }]}>
              {hours.map((h) => (
                <View key={h} style={[styles.line, { top: (h - start) * PX_PER_MIN, backgroundColor: colors.border }]} />
              ))}
              {r.items
                .filter((i) => !i.standby && !i.cancelledAt)
                .map((i) => {
                  const s = slotsByRoom[ri]!.get(i.id);
                  if (!s) return null;
                  const t = showTime(day, s.start, { missionZone, prefs });
                  const h = Math.max(44, s.minutes * PX_PER_MIN - 3);
                  const lit = highlight?.(i);
                  return (
                    <TouchableOpacity
                      key={i.id}
                      disabled={!onPressCase}
                      onPress={() => onPressCase?.(i)}
                      style={[
                        styles.block,
                        { top: (s.start - start) * PX_PER_MIN + 1, height: h, borderColor: lit ? colors.text : colors.borderStrong, backgroundColor: i.status === 'running' ? colors.surfaceSecondary : colors.surface },
                        i.newInDraft && styles.dashed,
                        lit && styles.lit,
                      ]}
                      accessibilityRole={onPressCase ? 'button' : undefined}
                      accessibilityLabel={
              s.guessed
                ? tr('{initials}, {operation}, about {time}, {minutes} minutes (guessed)', { initials: i.initials, operation: i.operation || tr('operation not named'), time: t.text, minutes: s.minutes })
                : tr('{initials}, {operation}, about {time}, {minutes} minutes', { initials: i.initials, operation: i.operation || tr('operation not named'), time: t.text, minutes: s.minutes })
            }
                      testID={`timeline-${i.id}`}
                    >
                      <Text style={[styles.blockTime, { color: colors.textSecondary }]} numberOfLines={1}>
                        {tr('about {time}{shift}{guess}', { time: t.text, shift: t.dayShift ? ` ${t.dayShift}` : '', guess: s.guessed ? ' ?' : '' })}
                      </Text>
                      <Text style={[styles.blockTitle, { color: colors.text }]} numberOfLines={h > 60 ? 2 : 1}>{`${i.initials} · ${i.operation || '—'}`}</Text>
                      {h > 70 ? <FaceStack slots={caseStack(i, imageOf)} size={18} /> : null}
                    </TouchableOpacity>
                  );
                })}
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: { paddingRight: spacing.md },
  headRow: { flexDirection: 'row' },
  head: { paddingHorizontal: spacing.xs, paddingBottom: spacing.xs, gap: 2, borderLeftWidth: 1 },
  room: { fontSize: typography.fontSize.base, lineHeight: lh(typography.fontSize.base), fontWeight: typography.fontWeight.bold },
  body: { flexDirection: 'row' },
  hour: { position: 'absolute', left: 0, right: 6, textAlign: 'right', fontFamily: SYSTEM_MONO_FAMILY, fontSize: typography.fontSize.xs, lineHeight: lh(typography.fontSize.xs) },
  col: { borderLeftWidth: 1, position: 'relative' },
  line: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  block: { position: 'absolute', left: 4, right: 4, borderWidth: 1, borderRadius: borderRadius.sm, paddingHorizontal: 6, paddingVertical: 3, gap: 1, overflow: 'hidden' },
  dashed: { borderStyle: 'dashed' },
  lit: { borderWidth: 2 },
  blockTime: { fontFamily: SYSTEM_MONO_FAMILY, fontSize: typography.fontSize.xs, lineHeight: lh(typography.fontSize.xs) },
  blockTitle: { fontSize: typography.fontSize.sm, lineHeight: lh(typography.fontSize.sm), fontWeight: typography.fontWeight.semibold },
});
