// apps/mobile/src/components/auth/SetUpAgainNotice.tsx
// The home screen's notice after a sign-in with a backup code: "Set up your authenticator again
// by <date>." with "Set up now", which opens the authenticator sheet (D10; wording in
// utils/setUpAgain.ts). Stays until the authenticator is set up again.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ShieldAlert } from 'lucide-react-native';
import { Button } from '../ui/Button';
import { useThemeColors } from '../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../utils/theme';
import type { SetUpAgainCard } from '../../utils/setUpAgain';

interface SetUpAgainNoticeProps {
  card: SetUpAgainCard;
  onSetUp: () => void;
}

const TEXT_SIZE = 15;
const DETAIL_SIZE = 13;

export const SetUpAgainNotice: React.FC<SetUpAgainNoticeProps> = ({ card, onSetUp }) => {
  const colors = useThemeColors();
  const accent = card.overdue ? colors.error : colors.primary;
  return (
    <View
      style={[styles.box, { backgroundColor: accent + '15', borderColor: accent + '55' }]}
      accessibilityRole="summary"
    >
      <View style={styles.row}>
        <ShieldAlert size={20} color={accent} />
        <View style={styles.texts}>
          <Text style={[styles.text, { color: colors.text }]}>{card.text}</Text>
          <Text style={[styles.detail, { color: colors.textSecondary }]}>{card.detail}</Text>
        </View>
      </View>
      <Button variant="default" size="sm" onPress={onSetUp} style={styles.button}>
        {card.button}
      </Button>
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    marginHorizontal: 20,
    marginBottom: 20,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  texts: {
    flex: 1,
  },
  // lineHeight in points (React Native doesn't take multipliers).
  text: {
    fontSize: TEXT_SIZE,
    lineHeight: Math.round(TEXT_SIZE * 1.4),
    fontWeight: '600',
  },
  detail: {
    fontSize: DETAIL_SIZE,
    lineHeight: Math.round(DETAIL_SIZE * 1.4),
    marginTop: spacing.xs,
  },
  button: {
    marginTop: spacing.md,
    alignSelf: 'flex-start',
  },
});

export default SetUpAgainNotice;
