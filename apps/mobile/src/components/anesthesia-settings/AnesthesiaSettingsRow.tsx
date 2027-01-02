// apps/mobile/src/components/anesthesia-settings/AnesthesiaSettingsRow.tsx
// The ways in to a mission's Anesthesia settings screen from another screen of the phone:
//
//   TheatreListSettingsRow   a row on the Theatre list, drawn for the mission's lead and for
//                            admins (what the phone's own rows say: the marker row of this
//                            mission, the account's admin flag)
//   AdminMissionSettingsRow  the mission's row in the admin dashboard, which is on another tab
//
// A row is a door and nothing more. Whether it is drawn gives nobody a right and takes none
// away: the screen asks the server what the person may do, and a person it refuses gets a page
// that can only be read. With the record switched off no row is drawn and no query runs.
import React, { useCallback } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { CommonActions, useNavigation } from '@react-navigation/native';
import { SETTINGS_PAGE_TITLE } from '@firstline/shared/anesthesia';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAnesthesiaFeature } from '../../hooks/useAnesthesiaFeature';
import { useMissionMarkers } from '../../hooks/useLeadLabels';
import { Turned } from '../../i18n/Turned';
import { said } from '../../utils/anesthesia/reader';
import { drawsSettingsDoor } from '../../utils/anesthesia/settingsPage';
import { borderRadius, spacing } from '../../utils/theme';
import { Text } from '../ui/Text';

/** The stack screen the rows open (navigation/PatientStackNavigator.tsx). */
export const SETTINGS_SCREEN = 'AnesthesiaSettings';

const DoorRow: React.FC<{ line?: string | null; onPress: () => void; testID: string }> = ({ line, onPress, testID }) => {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}
      accessibilityRole="button"
      accessibilityLabel={said(SETTINGS_PAGE_TITLE)}
      accessibilityHint={line ?? undefined}
      testID={testID}
    >
      <View style={styles.text}>
        <Text role="bodyStrong">{said(SETTINGS_PAGE_TITLE)}</Text>
        {line ? (
          <Text role="label" color="secondary">
            {line}
          </Text>
        ) : null}
      </View>
      <Turned><ChevronRight size={20} color={colors.textSecondary} /></Turned>
    </TouchableOpacity>
  );
};

/** On the Theatre list: for the mission's lead and for admins. Nothing for anyone else. */
export function TheatreListSettingsRow({ missionId }: { missionId: string | null }) {
  const { enabled } = useAnesthesiaFeature();
  const { user } = useAuth();
  const navigation = useNavigation();
  // With the record off the marker rows are not read.
  const markers = useMissionMarkers(missionId, enabled);
  const open = useCallback(() => {
    navigation.dispatch(CommonActions.navigate({ name: SETTINGS_SCREEN, params: { missionId } }));
  }, [navigation, missionId]);
  if (!enabled) return null;
  if (!drawsSettingsDoor({ isAdmin: !!user?.isAdmin, userId: user?.id ? String(user.id) : null, markers })) return null;
  return <DoorRow onPress={open} testID="theatre-anesthesia-settings" />;
}

/**
 * In the admin dashboard's mission form. `beforeOpen` closes the form first: iOS shows nothing
 * over an open sheet. Back on the settings screen returns to the Admin tab.
 */
export function AdminMissionSettingsRow({ missionId, line, beforeOpen }: { missionId: string; line?: string | null; beforeOpen?: () => void }) {
  const { enabled } = useAnesthesiaFeature();
  const navigation = useNavigation();
  const open = useCallback(() => {
    beforeOpen?.();
    navigation.dispatch(
      CommonActions.navigate({
        name: 'Dashboard',
        params: { screen: SETTINGS_SCREEN, params: { missionId, returnTo: 'Admin' }, initial: false },
      }),
    );
  }, [navigation, missionId, beforeOpen]);
  if (!enabled) return null;
  return <DoorRow line={line} onPress={open} testID="mission-anesthesia-settings-row" />;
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
