// apps/mobile/src/screens/admin/AdminDashboardScreen.tsx
import React, { useCallback } from 'react';
import {
  BackHandler,
  View,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  TouchableOpacity,
  Text,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { ChevronLeft, Database } from 'lucide-react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import AdminDashboardView from '../../components/admin/AdminDashboardView';
import type { AdminStackParamList } from '../../navigation/AdminStackNavigator';
import { androidStatusBarInset } from '../../utils/statusBarInset';
import { typeStyles } from '../../theme/typography';

/**
 * AdminDashboardScreen
 *
 * Entry point for the admin dashboard in the mobile app.
 * Contains the AdminDashboardView component with all admin sections.
 *
 * Features:
 * - Admin authentication check (via AdminContext)
 * - Dashboard container with all admin sections
 * - Search, refresh, and help functionality
 */
export default function AdminDashboardScreen() {
  const colors = useThemeColors();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<AdminStackParamList, 'AdminDashboard'>>();
  const initialSection = route.params?.initialSection ?? null;
  const initialEmail = route.params?.email ?? null;
  const openRequest = route.params?.at ?? null;
  // Opened by a notice: a Back row (and Android's Back) returns to Notifications (D7).
  const fromNotification = !!route.params?.fromNotification;
  const backToNotifications = useCallback(() => {
    navigation.setParams({ fromNotification: undefined } as never);
    navigation.navigate('Notifications' as never);
  }, [navigation]);
  useFocusEffect(
    useCallback(() => {
      if (!fromNotification) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        backToNotifications();
        return true;
      });
      return () => sub.remove();
    }, [fromNotification, backToNotifications]),
  );
  // Android draws edge to edge and SafeAreaView is a plain View there: without this the
  // header and search sit under the status bar. 0 on iPhone and under the demo banner.
  const statusBarInset = androidStatusBarInset(Platform.OS, useSafeAreaInsets().top);

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: colors.background, paddingTop: statusBarInset }]}
    >
      <StatusBar barStyle="light-content" backgroundColor={colors.background} />

      {/* Development: PowerSync Test Button */}
      {__DEV__ && (
        <TouchableOpacity
          style={[styles.devButton, { backgroundColor: colors.primary }]}
          onPress={() => navigation.navigate('PowerSyncTest' as never)}
        >
          <Database size={16} color={colors.primaryForeground} />
          <Text style={[styles.devButtonText, { color: colors.primaryForeground }]}>PowerSync Test</Text>
        </TouchableOpacity>
      )}

      {fromNotification && (
        <TouchableOpacity
          style={styles.backRow}
          onPress={backToNotifications}
          accessibilityRole="button"
          accessibilityLabel="Back to notifications"
          testID="admin-back-to-notifications"
        >
          <ChevronLeft size={20} color={colors.text} />
          <Text style={[styles.backText, { color: colors.text }]}>Notifications</Text>
        </TouchableOpacity>
      )}

      <View style={styles.content}>
        <AdminDashboardView
          initialOpenSection={initialSection}
          initialEmail={initialEmail}
          openRequest={openRequest}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: 12,
    gap: 4,
  },
  backText: {
    ...typeStyles.bodyStrong,
  },
  devButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    margin: 12,
    borderRadius: 8,
    gap: 8,
  },
  devButtonText: {
    ...typeStyles.bodyStrong,
  },
});
