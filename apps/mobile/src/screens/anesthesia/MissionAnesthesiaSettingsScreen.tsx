// apps/mobile/src/screens/anesthesia/MissionAnesthesiaSettingsScreen.tsx
// A mission's Anesthesia settings on the phone (round 2, phase 13; plan D4): the four settings
// a mission's lead or an admin answers, the team with its leads and each person's level, and
// what an admin holds for the whole organization. `missionId` null is an organization that
// keeps no missions.
//
// Ways in: the notice sent to a newly marked lead, a row on the Theatre list and the mission's
// row in the admin dashboard. A way in is a door: this screen asks the server what the person
// may do, every time it opens, and shows a read-only page to anyone it refuses.
//
// With the record switched off the frame draws its sentence and a way back; the page, its
// queries and its requests are never mounted.
import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { SETTINGS_PAGE_TITLE } from '@firstline/shared/anesthesia';
import { MissionAnesthesiaSettingsView } from '../../components/anesthesia-settings/MissionAnesthesiaSettingsView';
import { Text } from '../../components/ui/Text';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAnesthesiaMissionSettings } from '../../hooks/useAnesthesiaMissionSettings';
import { useBackToNotifications, type BackNavigation } from '../../hooks/useBackToNotifications';
import { Turned } from '../../i18n/Turned';
import { said } from '../../utils/anesthesia/reader';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { CHROME_MAX_FONT_SCALE } from '../../utils/textScale';
import { spacing } from '../../utils/theme';
import { AnesthesiaScreen, useHideTabBar } from './anesthesiaScreen';

const SettingsBody: React.FC<{ missionId: string | null; onBack: () => void }> = ({ missionId, onBack }) => {
  const colors = useThemeColors();
  const page = useAnesthesiaMissionSettings(missionId);
  return (
    <>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Back" testID="anesthesia-settings-back">
          <Turned><ChevronLeft size={28} color={colors.text} /></Turned>
        </TouchableOpacity>
        <Text role="sectionTitle" accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
          {said(SETTINGS_PAGE_TITLE)}
        </Text>
      </View>
      <MissionAnesthesiaSettingsView page={page} />
    </>
  );
};

export default function MissionAnesthesiaSettingsScreen() {
  useHideTabBar();
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'AnesthesiaSettings'>>();
  const missionId = route.params?.missionId ?? null;
  const fromNotification = !!route.params?.fromNotification;
  const returnTo = route.params?.returnTo;
  // Opened by a notice: Back returns to Notifications (notification taps, D7).
  const backToNotifications = useBackToNotifications(navigation as unknown as BackNavigation, fromNotification, 'PatientDashboard');

  const back = () => {
    if (fromNotification) {
      backToNotifications();
    } else if (returnTo) {
      // Opened from another tab (the admin dashboard): leave this tab as it was, then go back there.
      if (navigation.canGoBack()) navigation.goBack();
      (navigation.getParent() as { navigate: (name: string) => void } | undefined)?.navigate(returnTo);
    } else if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('PatientDashboard');
    }
  };

  // Keyed on the mission: another mission is another page, and nothing said or set for one
  // mission is shown for the next.
  return <AnesthesiaScreen onBack={back}>{() => <SettingsBody key={missionId ?? 'org'} missionId={missionId} onBack={back} />}</AnesthesiaScreen>;
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  back: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
  },
});
