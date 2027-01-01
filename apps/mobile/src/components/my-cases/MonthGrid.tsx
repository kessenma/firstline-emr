// apps/mobile/src/components/my-cases/MonthGrid.tsx
// The Month view (Q32): a grid like a calendar app, Monday first. Each day shows how many cases,
// the faces of who operates (up to three, then +n), and a dot for "draft not published"
// (outlined) or "needs a surgeon" (amber). Days outside the mission are dimmed. Tap a day for
// its Day view.
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../utils/theme';
import { SYSTEM_MONO_FAMILY } from '../../theme/typography';
import { WEEKDAY_LETTERS, cellLabel, type DayCell } from '../../utils/myCases/calendar';
import { FaceRow } from './Faces';

const lh = (n: number) => Math.round(n * 1.25);

export const MonthGrid: React.FC<{ cells: readonly DayCell[]; today: string; selected?: string | null; onPick: (day: string) => void; testID?: string }> = ({
  cells,
  today,
  selected,
  onPick,
  testID,
}) => {
  const colors = useThemeColors();
  const weeks: DayCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return (
    <View style={[styles.grid, { borderColor: colors.border }]} testID={testID}>
      <View style={styles.week}>
        {WEEKDAY_LETTERS.map((l, i) => (
          <Text key={i} style={[styles.head, { color: colors.textSecondary }]} accessible={false}>
            {l}
          </Text>
        ))}
      </View>
      {weeks.map((w) => (
        <View key={w[0]!.day} style={styles.week}>
          {w.map((c) => {
            const isToday = c.day === today;
            const isSel = c.day === selected;
            return (
              <TouchableOpacity
                key={c.day}
                style={[
                  styles.cell,
                  { borderColor: isSel ? colors.text : colors.border, backgroundColor: c.outside ? colors.surfaceSecondary : colors.surface },
                  isSel && styles.cellSelected,
                  (c.otherMonth || c.outside) && styles.dim,
                ]}
                onPress={() => onPick(c.day)}
                accessibilityRole="button"
                accessibilityLabel={cellLabel(c)}
                testID={`month-day-${c.day}`}
              >
                <View style={styles.cellTop}>
                  <View style={[styles.dayNum, isToday && { backgroundColor: colors.text }]}>
                    <Text style={[styles.dayText, { color: isToday ? colors.background : colors.text }]}>{String(Number(c.day.slice(8, 10)))}</Text>
                  </View>
                  <View style={styles.dots}>
                    {c.draft ? <View style={[styles.dot, { borderColor: colors.text, borderWidth: 1.5 }]} /> : null}
                    {c.needsSurgeon ? <View style={[styles.dot, { backgroundColor: colors.warning }]} /> : null}
                  </View>
                </View>
                {c.count ? <Text style={[styles.count, { color: colors.text }]}>{String(c.count)}</Text> : null}
                {c.faces.length ? (
                  <View style={styles.faces}>
                    <FaceRow people={c.faces} max={3} size={14} label="" />
                    {c.more > 0 ? <Text style={[styles.more, { color: colors.textSecondary }]}>{`+${c.more}`}</Text> : null}
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
      <View style={styles.legend} accessible accessibilityLabel="Outlined dot: draft not published. Amber dot: needs a surgeon.">
        <View style={[styles.dot, { borderColor: colors.text, borderWidth: 1.5 }]} />
        <Text style={[styles.legendText, { color: colors.textSecondary }]}>Draft not published</Text>
        <View style={[styles.dot, { backgroundColor: colors.warning, marginLeft: spacing.md }]} />
        <Text style={[styles.legendText, { color: colors.textSecondary }]}>Needs a surgeon</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  grid: { gap: 3 },
  week: { flexDirection: 'row', gap: 3 },
  head: { flex: 1, textAlign: 'center', fontSize: typography.fontSize.sm, lineHeight: lh(typography.fontSize.sm), fontWeight: typography.fontWeight.semibold },
  cell: { flex: 1, minHeight: 78, borderWidth: 1, borderRadius: borderRadius.sm, padding: 3, gap: 2 },
  cellSelected: { borderWidth: 2 },
  dim: { opacity: 0.5 },
  cellTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dayNum: { minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  dayText: { fontFamily: SYSTEM_MONO_FAMILY, fontSize: typography.fontSize.xs, lineHeight: lh(typography.fontSize.xs), fontWeight: typography.fontWeight.semibold },
  dots: { flexDirection: 'row', gap: 2 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  count: { fontFamily: SYSTEM_MONO_FAMILY, fontSize: typography.fontSize.md, lineHeight: lh(typography.fontSize.md), fontWeight: typography.fontWeight.bold },
  faces: { flexDirection: 'row', alignItems: 'center' },
  more: { fontSize: typography.fontSize.xs, lineHeight: lh(typography.fontSize.xs), marginLeft: 1 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
  legendText: { fontSize: typography.fontSize.sm, lineHeight: lh(typography.fontSize.sm) },
});
