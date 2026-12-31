// apps/mobile/src/components/medgemma/LookFirstMark.tsx
//
// The "look first" mark on a patient's card (docs/features/medgemma/telehealth.md, request (d);
// the web's components/medgemma/LookFirstMark.tsx): a small neutral label and the Beta badge. No
// reason, no colour of urgency, no priority: it only says read this form first. A tap on the
// badge says what it is and that a patient without the mark is not checked as safe.
import React from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LOOK_FIRST_WORDS } from '@firstline/shared/medgemma';
import { BETA_BADGE_LABEL } from '@firstline/shared/beta-features';
import { useThemeColors } from '../../contexts/ThemeContext';
import { typeStyles } from '../../theme/typography';

export const LookFirstMark: React.FC<{ testID?: string }> = ({ testID = 'look-first-mark' }) => {
  const colors = useThemeColors();
  const pill = [styles.pill, { borderColor: colors.borderStrong ?? colors.border }];
  return (
    <View style={styles.row} testID={testID}>
      <View style={pill}>
        <Text style={[styles.word, { color: colors.text }]}>{LOOK_FIRST_WORDS.mark}</Text>
      </View>
      <TouchableOpacity
        onPress={() => Alert.alert(LOOK_FIRST_WORDS.mark, LOOK_FIRST_WORDS.note)}
        accessibilityRole="button"
        accessibilityLabel={`${BETA_BADGE_LABEL}: ${LOOK_FIRST_WORDS.note}`}
        hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
        style={[pill, { backgroundColor: colors.surfaceTertiary }]}
        testID={`${testID}-beta`}
      >
        <Text style={[styles.word, { color: colors.text }]}>{BETA_BADGE_LABEL}</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2, marginBottom: 2 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1 },
  word: { ...typeStyles.overline, textTransform: 'none', letterSpacing: 0 },
});
