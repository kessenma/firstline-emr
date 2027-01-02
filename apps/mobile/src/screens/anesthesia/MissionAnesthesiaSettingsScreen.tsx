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
//
// Leaving with a setting changed and not saved asks once, "Close this form?" (the question every
// form of the record asks): the arrow in the header and Android's Back both ask. "Keep editing"
// stays, with what was set still set. Leaving saves nothing, and with nothing changed Back
// leaves at once. The iPhone's swipe back is switched off while a change is not saved: a swipe
// that is held half-way leaves the screen slid away (seen on a simulator), so the swipe does
// nothing then and the arrow asks.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { SETTINGS_PAGE_TITLE } from '@firstline/shared/anesthesia';
import { MissionAnesthesiaSettingsView } from '../../components/anesthesia-settings/MissionAnesthesiaSettingsView';
import { LEAVE_FORM_TITLE, askBeforeLeaving } from '../../components/patient-chart/anesthesia/parts';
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

const SettingsBody: React.FC<{
  missionId: string | null;
  onBack: () => void;
  /** Told whenever the page starts or stops holding a change that is not saved. */
  onUnsaved: (unsaved: boolean) => void;
  /** Opens the mission's drugs sheet. */
  onOpenDrugs: () => void;
}> = ({ missionId, onBack, onUnsaved, onOpenDrugs }) => {
  const colors = useThemeColors();
  const page = useAnesthesiaMissionSettings(missionId);
  const unsaved = page.unsaved;
  useEffect(() => {
    onUnsaved(unsaved);
  }, [unsaved, onUnsaved]);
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
      <MissionAnesthesiaSettingsView page={page} onOpenDrugs={onOpenDrugs} />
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
  // A setting changed on the page and not saved. `leaving`: the person answered "Close without
  // saving", so nothing asks again on the way out.
  const [unsaved, setUnsaved] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const asks = unsaved && !leaving;
  const asksNow = useRef(asks);
  asksNow.current = asks;
  // Opened by a notice: Back returns to Notifications (notification taps, D7). Not while the
  // question is still to be answered: a way back that is held must not go on to Notifications.
  const backToNotifications = useBackToNotifications(navigation as unknown as BackNavigation, fromNotification && !asks, 'PatientDashboard');

  // The way out the person chose, taken once "Close without saving" has been drawn as answered
  // (so the return to Notifications above is in place again before the screen goes).
  const wayOut = useRef<(() => void) | null>(null);
  // One question at a time: a second Back while it is open asks nothing more.
  const asking = useRef(false);
  const askThen = useCallback((leave: () => void) => {
    if (asking.current) return;
    asking.current = true;
    askBeforeLeaving(
      LEAVE_FORM_TITLE,
      () => {
        asking.current = false;
        wayOut.current = leave;
        setLeaving(true);
      },
      () => {
        asking.current = false;
      },
    );
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const leave = wayOut.current;
    wayOut.current = null;
    leave?.();
  }, [leaving]);

  // The iPhone's swipe back: off while a change is not saved (see the top of this file).
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !asks });
  }, [navigation, asks]);

  // Android's Back removes the screen without the header's arrow: it is held here, and goes on
  // only after the answer.
  useEffect(
    () =>
      navigation.addListener('beforeRemove', (e) => {
        if (!asksNow.current) return;
        e.preventDefault();
        askThen(() => navigation.dispatch(e.data.action));
      }),
    [navigation, askThen],
  );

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
  /** The header's arrow: asks first while a change is not saved. */
  const backAsking = () => (asksNow.current ? askThen(back) : back());
  /** The mission's drugs sheet, on top of this screen: Back there returns here. */
  const openDrugs = () => navigation.navigate('MissionDrugs', { missionId });

  // Keyed on the mission: another mission is another page, and nothing said or set for one
  // mission is shown for the next.
  return (
    <AnesthesiaScreen onBack={back}>
      {() => <SettingsBody key={missionId ?? 'org'} missionId={missionId} onBack={backAsking} onUnsaved={setUnsaved} onOpenDrugs={openDrugs} />}
    </AnesthesiaScreen>
  );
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
