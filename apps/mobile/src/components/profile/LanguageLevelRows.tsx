// apps/mobile/src/components/profile/LanguageLevelRows.tsx
// Docs: https://docs.firstline.care/clinicians/getting-started/
// One row per language a person speaks: the English name, its name in its own language under it
// (right to left for Arabic, Farsi, Dari, Pashto, Urdu) and, while editing, a level to pick
// (none, native, fluent, basic; board voice-tinyasr Q12). Old free-text values get a row without
// levels. Used by Profile, signup and the admin's person sheet.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  LANGUAGE_LEVELS,
  LANGUAGE_LEVEL_LABELS,
  knownLanguage,
  languageChipLabel,
  type LanguageLevel,
  type LanguageLevels,
} from '@firstline/shared/constants/knownLanguages';
import { Button } from '../ui/Button';
import { useThemeColors } from '../../contexts/ThemeContext';
import { darkColors } from '../../utils/colors';
import { typeStyles } from '../../theme/typography';
import { borderRadius, spacing } from '../../utils/theme';

export interface LanguageLevelRowsProps {
  languages: readonly string[];
  levels: LanguageLevels | null | undefined;
  /** Left out: read-only (the level shows in the name, "Arabic · native"). */
  onChangeLevel?: (language: string, level: LanguageLevel | null) => void;
  disabled?: boolean;
  /** `dark`: on the fixed dark ground of signup, drawn with the dark theme's roles. */
  surface?: 'theme' | 'dark';
}

export const LanguageLevelRows: React.FC<LanguageLevelRowsProps> = ({
  languages,
  levels,
  onChangeLevel,
  disabled = false,
  surface = 'theme',
}) => {
  const themeColors = useThemeColors();
  const colors = surface === 'dark' ? darkColors : themeColors;
  return (
    <View style={styles.list}>
      {languages.map((name) => {
        const known = knownLanguage(name);
        const level = levels?.[name] ?? null;
        return (
          <View
            key={name}
            style={[styles.row, { borderColor: colors.border }]}
            testID={`language-row-${name}`}
          >
            <Text style={[styles.name, { color: colors.text }]}>{languageChipLabel(name, level)}</Text>
            {known && known.nativeName !== known.name ? (
              <Text
                style={[
                  styles.native,
                  { color: colors.textSecondary, writingDirection: known.rtl ? 'rtl' : 'ltr' },
                ]}
              >
                {known.nativeName}
              </Text>
            ) : null}
            {onChangeLevel && known ? (
              <View style={styles.levels} accessibilityLabel={`Level of ${name}`}>
                {([null, ...LANGUAGE_LEVELS] as Array<LanguageLevel | null>).map((option) => (
                  <Button
                    key={option ?? 'none'}
                    size="sm"
                    surface={surface}
                    variant={option === level ? 'primary' : 'outline'}
                    onPress={() => onChangeLevel(name, option)}
                    disabled={disabled}
                    accessibilityLabel={`${name}: ${option ? LANGUAGE_LEVEL_LABELS[option] : 'no level'}`}
                    testID={`language-level-${name}-${option ?? 'none'}`}
                  >
                    {option ? LANGUAGE_LEVEL_LABELS[option] : 'None'}
                  </Button>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm,
  },
  row: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  name: {
    ...typeStyles.label,
  },
  native: {
    ...typeStyles.caption,
  },
  levels: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
});
