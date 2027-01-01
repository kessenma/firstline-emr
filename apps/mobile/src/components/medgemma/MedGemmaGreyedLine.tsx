// apps/mobile/src/components/medgemma/MedGemmaGreyedLine.tsx
// The line a MedGemma request shows while no local model is connected (docs/features/medgemma,
// D4): "Needs MedGemma, an optional local model · What it does", the link to the docs page on what
// it does and what computer it needs. The words and the address are the web's
// (@firstline/shared/medgemma; web: MedGemmaGreyedLine in components/medgemma/MedGemmaButton.tsx).
import React from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MEDGEMMA_NEEDED_LINE, medgemmaDocsUrl } from '@firstline/shared/medgemma';
import { useThemeColors } from '../../contexts/ThemeContext';
import { typeStyles } from '../../theme/typography';

export const MedGemmaGreyedLine: React.FC = () => {
  const colors = useThemeColors();
  return (
    <View style={styles.line}>
      <Text style={[styles.small, { color: colors.textSecondary }]}>{`${MEDGEMMA_NEEDED_LINE} · `}</Text>
      <TouchableOpacity
        onPress={() => void Linking.openURL(medgemmaDocsUrl()).catch(() => undefined)}
        accessibilityRole="link"
        accessibilityLabel="What MedGemma does"
      >
        <Text style={[styles.small, styles.link, { color: colors.text }]}>What it does</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  small: { ...typeStyles.caption },
  link: { textDecorationLine: 'underline' },
});
