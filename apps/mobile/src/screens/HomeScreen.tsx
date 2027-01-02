import React, { useState, useEffect, useRef, useCallback } from 'react';
import { shown } from '../i18n/words';
import { t } from '@firstline/shared/i18n';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Activity,
  Bell,
  ClipboardList,
  CalendarClock,
  MessageSquare,
  Plus,
  Settings,
  UserCog,
} from 'lucide-react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { RoleIcon } from '../components/ui/RoleIcon';
import { useThemeColors } from '../contexts/ThemeContext';
import { DemoHeaderMark } from '../components/demo/DemoHeaderMark';
import { useAuth } from '../contexts/AuthContext';
import { useDeviceType } from '../hooks/useDeviceType';
import { DataSettingsOnboardingSheet } from '../components/DataSettingsOnboardingSheet';
import { hasCompletedDataOnboarding } from '../utils/dataOnboarding';
import { useIsDemo } from '../hooks/useOrgProfile';
import { SURGERY_MODULE, useModule } from '../hooks/useModule';
import { androidStatusBarInset } from '../utils/statusBarInset';
import { useBottomChromeInset } from '../hooks/useBottomChrome';
import { accountTypeWord } from '@firstline/shared/patient';
import { isClinician, isKnownAccountType, isTriage } from '@firstline/shared/user';
import { useSetUpAgain } from '../hooks/useSetUpAgain';
import { openSheetAtOnce, setUpAgainCard } from '../utils/setUpAgain';
import { SetUpAgainNotice } from '../components/auth/SetUpAgainNotice';
import { TotpManagementSheet } from './user-profile/components/TotpManagementSheet';
import { typeStyles } from '../theme/typography';
import { Heading } from '../components/ui/Heading';
import { whatsNewSignals } from '../whatsNew/signals';

/** Room beside the welcome title: header padding (2 x 20), the icon (32) and its gap (12). */
const WELCOME_TITLE_INSET = 2 * 20 + 32 + 12;

interface QuickAction {
  icon: any;
  title: string;
  /** Not rendered — read by screen readers as the tile's hint */
  description: string;
  screen: string;
  /** Nested navigator params, e.g. `{ screen: 'AdminDashboard' }` for the Admin tab */
  params?: Record<string, unknown>;
  /** Icon tile fill and the icon on it: primary for the main actions, the quiet grey otherwise */
  fill: string;
  iconColor: string;
}

export default function HomeScreen() {
  const navigation = useNavigation();
  const { user, startDataSync } = useAuth();
  const { isTablet } = useDeviceType();
  const [showDataOnboarding, setShowDataOnboarding] = useState(false);

  // What's new once after an update waits for Home to be in front (whatsNew/signals.ts).
  useFocusEffect(
    useCallback(() => {
      whatsNewSignals.homeShown();
      return () => whatsNewSignals.homeHidden();
    }, []),
  );

  const isDemo = useIsDemo();
  const surgeryOn = useModule(SURGERY_MODULE);
  const demoSyncStartedRef = useRef(false);

  // Show data settings onboarding once after first login
  useEffect(() => {
    if (user && !hasCompletedDataOnboarding()) {
      if (isDemo) {
        // Demo: a small made-up dataset and nothing to choose, so sync starts without the
        // sheet. Nothing is marked as done: the first sign-in to an organization still asks.
        if (!demoSyncStartedRef.current) {
          demoSyncStartedRef.current = true;
          void startDataSync();
        }
        return;
      }
      // Delay slightly so the home screen renders first
      const timer = setTimeout(() => setShowDataOnboarding(true), 800);
      return () => clearTimeout(timer);
    }
  }, [user, isDemo, startDataSync]);

  const colors = useThemeColors();
  // Android draws edge to edge and SafeAreaView is a plain View there: without this the
  // greeting sits under the status bar. 0 on iPhone.
  const statusBarInset = androidStatusBarInset(Platform.OS, useSafeAreaInsets().top);
  // The FAB and the last rows stay above the tab bar and a minimized sheet's pill (UI-7): a
  // fixed 80 pt let the bar cover the FAB's lower edge on Android.
  const bottomChrome = useBottomChromeInset({ insideSafeAreaView: true });

  // After a sign-in with a backup code: set up the authenticator again (D10). When the days
  // are over, the authenticator sheet opens by itself before anything else.
  const setUpAgain = useSetUpAgain(!!user);
  const setUpCard = setUpAgainCard(setUpAgain.status);
  const [totpSheetOpen, setTotpSheetOpen] = useState(false);
  const totpSheetOpenedRef = useRef(false);
  useEffect(() => {
    if (
      openSheetAtOnce(setUpAgain.status, {
        openedBefore: totpSheetOpenedRef.current,
        otherSheetShown: showDataOnboarding || !hasCompletedDataOnboarding(),
      })
    ) {
      totpSheetOpenedRef.current = true;
      setTotpSheetOpen(true);
    }
  }, [setUpAgain.status, showDataOnboarding]);

  // Early return if no user (shouldn't happen but good for safety)
  if (!user) {
    return (
      <SafeAreaView style={[styles.safeArea, { paddingTop: statusBarInset }]}>
        <View style={styles.container}>
          <Text>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  // Quick actions based on user role (matching web app)
  const quickActions = ((): QuickAction[] => {
    const common: QuickAction[] = [
      {
        icon: MessageSquare,
        title: t('Messages'),
        description: t('Check your messages and communicate with team'),
        screen: 'Messages',
        fill: colors.primary,
        iconColor: colors.primaryForeground,
      },
      {
        icon: Bell,
        title: t('Notifications'),
        description: t('View your recent notifications'),
        screen: 'Notifications',
        fill: colors.secondary,
        iconColor: colors.secondaryForeground,
      },
      {
        icon: Settings,
        title: t('Settings'),
        description: t('Manage your account settings'),
        screen: 'Profile',
        fill: colors.secondary,
        iconColor: colors.secondaryForeground,
      },
    ];

    const roleSpecific: QuickAction[] = [];

    if (isKnownAccountType(user.accountType)) {
      roleSpecific.push({
        icon: ClipboardList,
        title: t('Patient Dashboard'),
        description: t('View and manage patient cases'),
        screen: 'Dashboard',
        fill: colors.primary,
        iconColor: colors.primaryForeground,
      });
      // My cases (docs/features/my-cases D14): the operations this person is on, by day. The
      // surgery module's tile (org-modules seam): hidden while the module is off.
      if (surgeryOn) {
        roleSpecific.push({
          icon: CalendarClock,
          title: 'My cases',
          description: "Today's operations you are on, and the Theatre list",
          screen: 'Dashboard',
          // initial: false keeps the patient dashboard under My cases when the tab wasn't open yet,
          // so Back and the tab lead to it (without it My cases became the tab's only screen).
          params: { screen: 'MyCases', initial: false },
          fill: colors.secondary,
          iconColor: colors.secondaryForeground,
        });
      }
    }

    if (user.isAdmin) {
      roleSpecific.push({
        icon: UserCog,
        title: t('Admin Dashboard'),
        description: t('Manage users and system settings'),
        screen: 'Admin',
        params: { screen: 'AdminDashboard' },
        fill: colors.secondary,
        iconColor: colors.secondaryForeground,
      });
    }

    return [...roleSpecific, ...common];
  })();

  // Percentage widths keep the grid correct regardless of the container's real
  // width — tablets render the tab bar on the left, so window width would lie.
  const cellWidth = isTablet ? '33.333%' : '50%';

  const handleActionPress = (action: QuickAction) => {
    // @ts-ignore - navigation types
    navigation.navigate(action.screen, action.params);
  };

  const getRoleMessage = () => {
    if (isClinician(user.accountType)) return t('Ready to care for your patients');
    if (isTriage(user.accountType)) return t('Ready to manage incoming cases');
    return t('Ready to get started');
  };

  return (
    <SafeAreaView
      style={[
        styles.safeArea,
        { backgroundColor: colors.background, paddingTop: statusBarInset },
      ]}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={{ paddingBottom: bottomChrome + FAB_GAP + FAB_SIZE + FAB_GAP }}
        showsVerticalScrollIndicator={false}
      >
        {/* Welcome Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Activity size={32} color={colors.primary} />
            <View style={styles.headerText}>
              <Heading horizontalInset={WELCOME_TITLE_INSET} style={styles.welcomeTitle}>
                Welcome back, {user.firstName}!
              </Heading>
              {/* The demo mark sits beside the line under the title while the demo banner is
                  closed; it renders nothing anywhere else. */}
              <View style={styles.subtitleRow}>
                <Text
                  style={[
                    styles.welcomeSubtitle,
                    { color: colors.textSecondary },
                  ]}
                >
                  {getRoleMessage()}
                </Text>
                <DemoHeaderMark />
              </View>
            </View>
          </View>
        </View>

        {/* Account meta — compact chips instead of a stacked info card */}
        <View style={styles.metaRow}>
          <View
            style={[
              styles.chip,
              {
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.border,
              },
            ]}
          >
            <RoleIcon accountType={user.accountType} size={14} />
            <Text style={[styles.chipText, { color: colors.text }]}>
              {shown(accountTypeWord(user.accountType))}
            </Text>
          </View>

          {user.isAdmin && (
            <View
              style={[
                styles.chip,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                },
              ]}
            >
              <UserCog size={14} color={colors.textSecondary} />
              <Text style={[styles.chipText, { color: colors.text }]}>
                Administrator
              </Text>
            </View>
          )}

          {user.doctorSpecialty && user.doctorSpecialty.length > 0 && (
            <View
              style={[
                styles.chip,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text
                style={[styles.chipText, { color: colors.text }]}
                numberOfLines={1}
              >
                {user.doctorSpecialty.join(', ')}
              </Text>
            </View>
          )}
        </View>

        {/* Set up the authenticator again after a backup code (D10) */}
        {setUpCard && (
          <SetUpAgainNotice card={setUpCard} onSetUp={() => setTotpSheetOpen(true)} />
        )}

        {/* Quick Actions */}
        <View style={styles.actionsSection}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Quick Actions
          </Text>
          <View style={styles.actionsGrid}>
            {quickActions.map(action => (
              <View
                key={action.title}
                style={[styles.actionCell, { width: cellWidth }]}
              >
                <TouchableOpacity
                  style={[
                    styles.actionCard,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                  onPress={() => handleActionPress(action)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={action.title}
                  accessibilityHint={action.description}
                >
                  <View
                    style={[
                      styles.actionIcon,
                      { backgroundColor: action.fill },
                    ]}
                  >
                    <action.icon size={26} color={action.iconColor} />
                  </View>
                  <Text
                    style={[styles.actionTitle, { color: colors.text }]}
                    numberOfLines={2}
                  >
                    {action.title}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text
            style={[styles.footerText, { color: colors.textSecondary }]}
          >
            Logged in as {user.email}
          </Text>
          {user.countries && user.countries.length > 0 && (
            <Text
              style={[styles.footerText, { color: colors.textSecondary }]}
            >
              {t('Regions: {list}', { list: user.countries.join(', ') })}
            </Text>
          )}
        </View>
      </ScrollView>

      {/* Create Patient FAB */}
      <TouchableOpacity
        style={[styles.fab, { backgroundColor: colors.primary, bottom: bottomChrome + FAB_GAP }]}
        onPress={() => (navigation as any).navigate('CreatePatient')}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Create patient"
      >
        <Plus size={24} color={colors.primaryForeground} />
      </TouchableOpacity>

      {/* First-login data settings onboarding */}
      <DataSettingsOnboardingSheet
        visible={showDataOnboarding}
        onClose={() => setShowDataOnboarding(false)}
        onComplete={(payload) => {
          void startDataSync({
            queuedModelDownloads: payload.queuedModelDownloads,
            translationModelWifiOnly: payload.translationModelWifiOnly,
          });
        }}
      />

      {/* Set up the authenticator again after a backup code (D10) */}
      <TotpManagementSheet
        visible={totpSheetOpen}
        onClose={() => {
          setTotpSheetOpen(false);
          void setUpAgain.refresh();
        }}
        onChanged={() => void setUpAgain.refresh()}
        userEmail={user.email}
        notice={setUpCard?.text}
      />

    </SafeAreaView>
  );
}

/** The Create Patient button and its gap above the bottom chrome. */
const FAB_SIZE = 56;
const FAB_GAP = 16;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  header: {
    padding: 20,
    paddingTop: 10,
    paddingBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerText: {
    flexShrink: 1,
    marginLeft: 12,
  },
  welcomeTitle: {
    marginBottom: 4,
  },
  welcomeSubtitle: {
    ...typeStyles.reading,
  },
  subtitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 8,
    rowGap: 4,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 20,
    marginBottom: 24,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: '100%',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  actionsSection: {
    // Cells carry their own 6pt gutter, so pull the grid back to a 20pt margin
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 12,
    paddingHorizontal: 6,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  actionCell: {
    padding: 6,
  },
  actionCard: {
    // Cells stretch to the tallest in their row; flex makes every card match it
    flex: 1,
    minHeight: 118,
    paddingVertical: 18,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  actionIcon: {
    width: 50,
    height: 50,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  actionTitle: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  footer: {
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  footerText: {
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 4,
  },
  fab: {
    position: 'absolute',
    right: 20,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
});
