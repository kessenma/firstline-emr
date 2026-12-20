// apps/mobile/src/screens/anesthesia/AnesthesiaLimitsScreen.tsx
// "Local anesthetic limits" (anesthesia prototype): where a clinician chooses the table the
// limit check uses, or leaves the check off. Also opened from Settings, under the prototype's
// switch.
import React from 'react';
import { useNavigation } from '@react-navigation/native';
import { LimitsView } from '../../components/patient-chart/anesthesia/LimitsView';
import { useLimitSettings } from '../../hooks/useAnesthesiaLimits';
import { PrototypeScreen, useHideTabBar } from './prototypeScreen';

export default function AnesthesiaLimitsScreen() {
  const navigation = useNavigation();
  useHideTabBar();
  const { settings, setSettings } = useLimitSettings();
  return (
    <PrototypeScreen onBack={() => navigation.goBack()}>
      <LimitsView settings={settings} onChange={setSettings} onClose={() => navigation.goBack()} />
    </PrototypeScreen>
  );
}
