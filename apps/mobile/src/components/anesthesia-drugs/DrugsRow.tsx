// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/mobile/src/components/anesthesia-drugs/DrugsRow.tsx
// The way in to a mission's drugs sheet from the Theatre list (docs/features/anesthesia/
// drugs-on-a-mission, phase DR3): one row, for everyone who sees that list. The other way in
// is a button on the mission's Anesthesia settings screen (SettingsDrugsLink.tsx).
//
// A way in is a door and nothing more: everyone on the mission reads the sheet, and the screen
// behind the door shows only the rows this phone holds. With the record switched off nothing
// is drawn and no query runs.
import React, { useCallback } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { CommonActions, useNavigation } from '@react-navigation/native';
import { t } from '@firstline/shared/i18n';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAnesthesiaFeature } from '../../hooks/useAnesthesiaFeature';
import { Turned } from '../../i18n/Turned';
import { borderRadius, spacing } from '../../utils/theme';
import { Text } from '../ui/Text';

/** The stack screen the ways in open (navigation/PatientStackNavigator.tsx). */
export const DRUGS_SCREEN = 'MissionDrugs';

/** On the Theatre list: for everyone who sees the list. Nothing while the record is off. */
export function TheatreListDrugsRow({ missionId }: { missionId: string | null }) {
  const { enabled } = useAnesthesiaFeature();
  const colors = useThemeColors();
  const navigation = useNavigation();
  const open = useCallback(() => {
    navigation.dispatch(CommonActions.navigate({ name: DRUGS_SCREEN, params: { missionId } }));
  }, [navigation, missionId]);
  if (!enabled) return null;
  return (
    <TouchableOpacity
      onPress={open}
      style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}
      accessibilityRole="button"
      accessibilityLabel={t('Drugs on this mission')}
      testID="theatre-drugs-sheet"
    >
      <View style={styles.text}>
        <Text role="bodyStrong">{t('Drugs on this mission')}</Text>
      </View>
      <Turned>
        <ChevronRight size={20} color={colors.textSecondary} />
      </Turned>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    minHeight: 48,
  },
  text: {
    flex: 1,
    gap: 2,
  },
});
