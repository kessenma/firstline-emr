// apps/mobile/src/screens/PatientChartScreen.tsx
// Screen component for patient chart - wraps chart view with context provider
// Hides tab bar when viewing patient chart for immersive experience

import { useCallback, useEffect, useId } from 'react';
import { View, StyleSheet } from 'react-native';
import { useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import { useNavigation } from '@react-navigation/native';
import { PatientChartProvider } from '../components/patient-chart/PatientChartContext';
import { PatientChartView } from '../components/patient-chart/PatientChartView';
import { useTabBarVisibility } from '../contexts/TabBarVisibilityContext';
import { useSecureScreen } from '../hooks/useSecureScreen';
import { useRecordChartOpen } from '../hooks/useChartOpenRecord';
import { useChartOnPhone } from '../hooks/useChartOnPhone';
import { ChartNotOnPhoneNotice } from '../components/patient-chart/ChartNotOnPhoneNotice';
import { CHART_GONE_NOTICE_MS } from '../utils/chartOnPhone';
import { useBackToNotifications, type BackNavigation } from '../hooks/useBackToNotifications';
import { ANESTHESIA_RECORD_MODULE, useModule } from '../hooks/useModule';

type RootStackParamList = {
  PatientChart: { patientId: string; initialTab?: string; returnTo?: string; fromNotification?: boolean };
};

type PatientChartScreenRouteProp = RouteProp<
  RootStackParamList,
  'PatientChart'
>;

export default function PatientChartScreen() {
  // Android: no screenshots or recents picture of a chart (services/secureScreen.ts).
  useSecureScreen();
  const navigation = useNavigation();
  const navigationAny = navigation as any;
  const route = useRoute<PatientChartScreenRouteProp>();
  const { patientId, initialTab, returnTo, fromNotification } = route.params;
  const anesthesiaOn = useModule(ANESTHESIA_RECORD_MODULE);
  // The record of chart access: this phone opened this chart (sent, or queued offline).
  useRecordChartOpen(patientId);
  const { hideTabBar, showTabBar } = useTabBarVisibility();
  // This chart's own hold on the tab bar: sheets opened on the chart release only theirs.
  const tabBarKey = `patient-chart:${useId()}`;

  // Hide tab bar when this screen is focused, show when leaving
  useFocusEffect(
    useCallback(() => {
      // Hide tab bar when screen comes into focus
      console.log('📱 [PatientChart] Screen focused - hiding tab bar');
      hideTabBar(tabBarKey);

      // Show tab bar when screen loses focus (going back)
      return () => {
        console.log('📱 [PatientChart] Screen unfocused - showing tab bar');
        showTabBar(tabBarKey);
      };
    }, [hideTabBar, showTabBar, tabBarKey])
  );

  // Opened by a notice: Back pops the chart and returns to Notifications (D7).
  const backToNotifications = useBackToNotifications(
    navigation as unknown as BackNavigation,
    fromNotification,
    'PatientDashboard',
  );

  const handleBack = useCallback(() => {
    if (fromNotification) {
      backToNotifications();
    } else if (returnTo) {
      // Navigate back to the originating tab (e.g. Notifications)
      (navigation as any).navigate(returnTo);
    } else if (navigation.canGoBack()) {
      navigation.goBack();
    }
  }, [navigation, returnTo, fromNotification, backToNotifications]);

  // The phone holds only the charts this person may open. One that leaves while open (a look
  // ended, removed from the care team) says so and goes back; one that was just granted shows
  // that it is on its way (utils/chartOnPhone.ts).
  const onPhone = useChartOnPhone(patientId);
  useEffect(() => {
    if (onPhone !== 'gone') return;
    const timer = setTimeout(handleBack, CHART_GONE_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [onPhone, handleBack]);

  if (onPhone === 'gone' || onPhone === 'arriving' || onPhone === 'not-here') {
    return (
      <View style={styles.container}>
        <ChartNotOnPhoneNotice state={onPhone} onBack={handleBack} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* key: a new patient always gets fresh chart state, even if the screen is reused. */}
      <PatientChartProvider key={patientId} patientId={patientId} initialTab={initialTab}>
        <PatientChartView
          onBack={handleBack}
          onGoToChatAfterSend={(threadId) =>
            navigationAny.navigate('Messages', { openThreadId: threadId })
          }
          // Anesthesia record (Beta): the chart shows its bar only while the organization has
          // the module on (org-modules seam), and only here, where these screens can be reached.
          onStartAnesthesiaCase={anesthesiaOn ? () => navigationAny.navigate('AnesthesiaStart', { patientId }) : undefined}
          onStartAnesthesiaShortCase={anesthesiaOn ? () => navigationAny.navigate('AnesthesiaShortCase', { patientId }) : undefined}
          onOpenAnesthesiaCases={anesthesiaOn ? () => navigationAny.navigate('AnesthesiaCases', { patientId }) : undefined}
          onOpenAnesthesiaAssessment={anesthesiaOn ? () => navigationAny.navigate('AnesthesiaAssessment', { patientId }) : undefined}
        />
      </PatientChartProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
