// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/mobile/src/screens/anesthesia/MissionDrugsScreen.tsx
// A mission's drugs sheet on the phone (docs/features/anesthesia/drugs-on-a-mission, phase
// DR3): one row per drug and strength, read by everyone on the mission from the rows this
// phone holds, with no connection too, and changed by the people who keep the sheet.
// `missionId` null is an organization that keeps no missions.
//
// Ways in: a row on the Theatre list and a button on the mission's Anesthesia settings screen.
// A way in is a door. The Change button is a door too: the server decides when a change
// arrives, and a change it refuses stays beside its row with the server's own sentence.
//
// With the record switched off the frame draws its sentence and a way back; the sheet, its
// queries and its requests are never mounted. The anesthesia record never reads the sheet.
//
// Leaving with a row's form changed and not saved asks once, "Close this form?" (the question
// every form of the record asks). Leaving saves nothing.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { t } from '@firstline/shared/i18n';
import { MissionDrugSheetView } from '../../components/anesthesia-drugs/MissionDrugSheetView';
import { BetaBadge, LEAVE_FORM_TITLE, askBeforeLeaving } from '../../components/patient-chart/anesthesia/parts';
import { Text } from '../../components/ui/Text';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useMissionDrugSheet } from '../../hooks/useMissionDrugSheet';
import { Turned } from '../../i18n/Turned';
import type { PatientStackParamList } from '../../navigation/PatientStackNavigator';
import { CHROME_MAX_FONT_SCALE } from '../../utils/textScale';
import { spacing } from '../../utils/theme';
import { AnesthesiaScreen, useHideTabBar } from './anesthesiaScreen';

const SheetBody: React.FC<{
  missionId: string | null;
  onBack: () => void;
  /** Told whenever a row's form starts or stops holding a change that is not saved. */
  onUnsaved: (unsaved: boolean) => void;
}> = ({ missionId, onBack, onUnsaved }) => {
  const colors = useThemeColors();
  const sheet = useMissionDrugSheet(missionId);
  const unsaved = sheet.unsaved;
  useEffect(() => {
    onUnsaved(unsaved);
  }, [unsaved, onUnsaved]);
  return (
    <>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel={t('Back')} testID="drug-sheet-back">
          <Turned>
            <ChevronLeft size={28} color={colors.text} />
          </Turned>
        </TouchableOpacity>
        <Text role="sectionTitle" accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>
          {t('Drugs on this mission')}
        </Text>
        <BetaBadge maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE} testID="drug-sheet-badge" />
      </View>
      <MissionDrugSheetView sheet={sheet} />
    </>
  );
};

export default function MissionDrugsScreen() {
  useHideTabBar();
  const navigation = useNavigation<StackNavigationProp<PatientStackParamList>>();
  const route = useRoute<RouteProp<PatientStackParamList, 'MissionDrugs'>>();
  const missionId = route.params?.missionId ?? null;
  const [unsaved, setUnsaved] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const asks = unsaved && !leaving;
  const asksNow = useRef(asks);
  asksNow.current = asks;

  // The way out the person chose, taken once "Close without saving" has been answered.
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

  // The iPhone's swipe back: off while a change is not saved, so the arrow asks.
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
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('PatientDashboard');
  };
  /** The header's arrow: asks first while a change is not saved. */
  const backAsking = () => (asksNow.current ? askThen(back) : back());

  // Keyed on the mission: another mission is another sheet, and a form opened on one is never
  // shown for the next.
  return (
    <AnesthesiaScreen onBack={back}>
      {() => <SheetBody key={missionId ?? 'org'} missionId={missionId} onBack={backAsking} onUnsaved={setUnsaved} />}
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
