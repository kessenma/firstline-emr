// apps/mobile/src/components/my-cases/Faces.tsx
// Faces on the phone's case lists (next.md §1, Q31), always through the shared Avatar: an
// account's photo where the phone can load it, initials otherwise. Patients never get a face.
//
//   Face        one person
//   FaceStack   the people on one case: surgeon, anesthesia, assistant, with a dashed empty circle
//               for a missing place (an ask shows its face with a dashed ring)
//   FaceRow     a few faces then "+n" (room headers, a month's day, "Today with", call answers)
import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Avatar } from '../ui/Avatar';
import { useThemeColors } from '../../contexts/ThemeContext';
import { typography } from '../../utils/theme';
import { initialsForName, stackLabel, type FacePerson, type StackSlot } from '../../utils/myCases/faces';

export const Face: React.FC<{ person: { name: string; image?: string | null }; size?: number; dashed?: boolean; dim?: boolean; style?: StyleProp<ViewStyle> }> = ({
  person,
  size = 28,
  dashed,
  dim,
  style,
}) => {
  const colors = useThemeColors();
  return (
    <View
      style={[
        styles.ring,
        { width: size + 4, height: size + 4, borderRadius: (size + 4) / 2, borderColor: colors.surface, opacity: dim ? 0.45 : 1 },
        dashed && { borderColor: colors.borderStrong, borderStyle: 'dashed' },
        style,
      ]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Avatar
        // A new URL (fresh signed link) tries the picture again after a failed one.
        key={person.image ?? 'initials'}
        src={person.image ?? undefined}
        initials={initialsForName(person.name)}
        alt={person.name}
        size={size}
        style={{ borderWidth: 1, borderColor: colors.borderStrong }}
        textStyle={{ color: colors.text, fontWeight: typography.fontWeight.semibold, fontSize: Math.max(typography.fontSize.xs - 2, Math.round(size * 0.38)) }}
      />
    </View>
  );
};

/** A dashed empty circle: a place on the case nobody is in yet. */
export const EmptyFace: React.FC<{ size?: number }> = ({ size = 28 }) => {
  const colors = useThemeColors();
  return (
    <View
      style={[styles.empty, { width: size, height: size, borderRadius: size / 2, borderColor: colors.borderStrong, margin: 2 }]}
      accessible={false}
      importantForAccessibility="no"
    />
  );
};

/** The people on a case, one place each (surgeon, anesthesia, assistant), overlapping a little. */
export const FaceStack: React.FC<{ slots: readonly StackSlot[]; size?: number; testID?: string }> = ({ slots, size = 26, testID }) => (
  <View style={styles.stack} accessible accessibilityLabel={stackLabel(slots)} testID={testID}>
    {slots.map((s, i) => (
      <View key={s.role} style={[styles.stackItem, i > 0 && { marginLeft: -4 }]}>
        {s.people.length ? <Face person={s.people[0]!} size={size} dashed={s.asked} /> : <EmptyFace size={size} />}
      </View>
    ))}
  </View>
);

/** A few faces then "+n". `label` is what a screen reader says for the row. */
export const FaceRow: React.FC<{ people: ReadonlyArray<{ key: string; name: string; image?: string | null }>; max?: number; size?: number; label?: string; dim?: boolean }> = ({
  people,
  max = 4,
  size = 24,
  label,
  dim,
}) => {
  const colors = useThemeColors();
  if (people.length === 0) return null;
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  return (
    <View style={styles.row} accessible accessibilityLabel={label ?? people.map((p) => p.name).join(', ')}>
      {shown.map((p, i) => (
        <View key={p.key} style={i > 0 ? { marginLeft: -4 } : undefined}>
          <Face person={p} size={size} dim={dim} />
        </View>
      ))}
      {more > 0 ? <Text style={[styles.more, { color: colors.textSecondary }]}>{`+${more}`}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  ring: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  empty: { borderWidth: 1.5, borderStyle: 'dashed' },
  stack: { flexDirection: 'row', alignItems: 'center' },
  stackItem: {},
  row: { flexDirection: 'row', alignItems: 'center' },
  more: { marginLeft: 4, fontSize: typography.fontSize.sm, lineHeight: Math.round(typography.fontSize.sm * 1.25), fontWeight: typography.fontWeight.semibold },
});
