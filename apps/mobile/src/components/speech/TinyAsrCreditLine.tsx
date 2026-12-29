// apps/mobile/src/components/speech/TinyAsrCreditLine.tsx
// Docs: https://docs.firstline.care/about/sources-and-credits/
// The TinyASR credit line (under the dictation tip, on the speech pack). Tapping it opens the
// credits sheet with the full table and licence texts.

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { typeStyles } from '../../theme/typography';
import { TINYASR_CREDITS_OPEN, TINYASR_CREDIT_LINE } from '../../utils/speech/tinyAsrCredits';
import { SpeechCreditsSheet } from './SpeechCreditsSheet';

interface Props {
  /** The line's words (default: the dictation credit line). */
  text?: string;
  /** Centre the line (dictation sheet). */
  centered?: boolean;
}

export const TinyAsrCreditLine: React.FC<Props> = ({ text = TINYASR_CREDIT_LINE, centered }) => {
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${text}. ${TINYASR_CREDITS_OPEN}`}
        style={[styles.row, centered && styles.centered]}
      >
        <Text style={[styles.text, { color: colors.textSecondary }]}>
          {text}
          {' · '}
          <Text style={[styles.link, { color: colors.primary }]}>{TINYASR_CREDITS_OPEN}</Text>
        </Text>
      </TouchableOpacity>
      <SpeechCreditsSheet visible={open} onClose={() => setOpen(false)} />
    </View>
  );
};

const styles = StyleSheet.create({
  row: { paddingVertical: 4 },
  centered: { alignItems: 'center' },
  text: { ...typeStyles.caption },
  link: { textDecorationLine: 'underline' },
});

export default TinyAsrCreditLine;
