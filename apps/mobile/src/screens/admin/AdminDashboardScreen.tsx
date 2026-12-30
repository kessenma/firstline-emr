// apps/mobile/src/screens/admin/AdminDashboardScreen.tsx
import React from 'react';
import {
  View,
  StyleSheet,
  SafeAreaView,
  StatusBar,
  TouchableOpacity,
  Text,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Database } from 'lucide-react-native';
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
