// apps/mobile/src/navigation/MainNavigator.tsx
// Main tab navigation component


import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  NavigationContainer,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  Home,
  MessageCircle,
  Bell,
  Grid3x3,
  User,
  Shield,
} from 'lucide-react-native';
import { View, ActivityIndicator, StyleSheet } from 'react-native';

import { NavigationBar } from '../components/NavigationBar';
import { ConnectionStatusOverlay } from '../components/ConnectionStatusOverlay';
import { useConnectionToasts, ConnectionToastsProvider } from '../hooks/useConnectionToasts';
import { useDeviceType } from '../hooks/useDeviceType';
import { HomeStackNavigator } from './HomeStackNavigator';
import MessagesScreen from '../screens/MessagesScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import { ProfileStackNavigator } from './ProfileStackNavigator';
import { AdminStackNavigator } from './AdminStackNavigator';
import { usePatientPhotoQueueDrain } from '../hooks/usePatientPhotoQueueDrain';
import { useOfflineClaims } from '../hooks/useOfflineClaims';
import { useChartLookRefresh, useChartOpenQueueDrain } from '../hooks/useChartOpenRecord';
import { PatientStackNavigator } from './PatientStackNavigator';
import { setNavigationRef } from '../services/PushNotificationService';
import { setGoLinkNavigationReady } from '../services/GoLinkService';
import { setNoticeTapsReady } from '../services/noticeTaps';
import { isGoLink } from '../utils/staffBotLinks';
import { isHandledAppLink } from '../utils/appLinks';
import { useSafeUnreadCount } from '../hooks/useSafeUnreadCount';
import { useVoipRegistration } from '../hooks/useVoipRegistration';
import { useRefreshNotificationsOnForeground } from '../hooks/useRefreshNotificationsOnForeground';
import { IncomingCallHost } from '../components/calls/IncomingCallHost';
import { WhatsNewLaunchHost } from '../components/whats-new/WhatsNewLaunchHost';
import { OrgLogo } from '../components/org/OrgLogo';
import { useAuth } from '../contexts/AuthContext';
import { isClinician } from '@firstline/shared/user';
import { draftReminder } from '../services/myCasesReminder';
import { useOpenStartScreen } from '../hooks/useStartScreen';
import { SURGERY_MODULE, useModule } from '../hooks/useModule';
import { useThemeColors } from '../contexts/ThemeContext';

const Tab = createBottomTabNavigator();

// The signed-in user's type lives with AuthContext's other session types.
export type { SessionUser } from '../types/session';

// Tab screens are plain components defined once: a component created during render (or
// memoized on a prop) gets a new identity whenever that changes, and React Navigation then
// unmounts and remounts the tab with all its state.
function HomeTab() {
  return <HomeStackNavigator />;
}

function DashboardTab() {
  return <PatientStackNavigator />;
}

function AdminTab() {
  return <AdminStackNavigator />;
}

function ProfileTab() {
  return <ProfileStackNavigator />;
}

/**
 * The signed-in tabs. Reads the user from AuthContext (its one owner), so the tab tint and
 * the Admin tab follow an account type switch or a rights change from the server.
 */
export const MainNavigator: React.FC = () => {
  const { user } = useAuth();
  const colors = useThemeColors();
  const [isReady, setIsReady] = useState(false);
  const navigationRef = useRef(createNavigationContainerRef());

  // Connection toast notifications (fires toasts on offline/online transitions)
  const { notifyOfflineSave } = useConnectionToasts();

  // Register this device's PushKit token so colleagues can ring it. Reaching
  // MainNavigator means there is a session, which the endpoint requires.
  useVoipRegistration(!!user);

  // Patient photos taken offline go out once the phone is online (ST-9).
  usePatientPhotoQueueDrain(!!user);
  // Claims made offline ("I can take it" on a case call) go out once online; a lost one is told.
  useOfflineClaims(!!user);
  // Chart opens recorded while offline (record of chart access).
  useChartOpenQueueDrain(!!user);
  // The person's running 24-hour looks at charts outside their care team.
  useChartLookRefresh(user?.id ? String(user.id) : null, isClinician(user?.accountType) && !user?.isAdmin);

  // Delay initialization to avoid race conditions
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsReady(true);
    }, 100);

    return () => clearTimeout(timer);
  }, []);

  // Set navigation ref after component is ready
  useEffect(() => {
    if (isReady && navigationRef.current) {
      setNavigationRef(navigationRef);
    }
  }, [isReady]);

  // Telegram notice links and notification taps wait for the navigator (GoLinkService,
  // services/noticeTaps.ts).
  useEffect(
    () => () => {
      setGoLinkNavigationReady(false);
      setNoticeTapsReady(false);
    },
    [],
  );

  const { isTablet } = useDeviceType();

  // Use the safe unread count hook
  const { unreadCount } = useSafeUnreadCount(isReady ? user?.id : undefined);

  // Notification list and counts refetch when the app comes back to the foreground.
  useRefreshNotificationsOnForeground(isReady);

  // My cases: the 5-minute draft reminder listens to the app going to the background (D10),
  // and the Start screen setting opens My cases once per launch (D14).
  useEffect(() => {
    draftReminder.start();
    return () => draftReminder.stop();
  }, []);
  const [navReady, setNavReady] = useState(false);
  // My cases is the surgery module's (org-modules seam, D9): while it is off the app opens on
  // the usual landing page, whatever the setting says.
  const surgeryOn = useModule(SURGERY_MODULE);
  const openMyCases = useCallback(() => {
    const nav = navigationRef.current as unknown as { navigate: (name: string, params?: object) => void } | null;
    if (surgeryOn) nav?.navigate('Dashboard', { screen: 'MyCases', initial: false });
  }, [surgeryOn]);
  useOpenStartScreen(user?.id ? String(user.id) : null, navReady, openMyCases);

  // Guard must stay below every hook call: `user` goes falsy on logout, and an
  // early return above the hooks would change hook count between renders.
  if (!user || !user.id) {
    return null;
  }

  // Show loading while initializing
  if (!isReady) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <OrgLogo style={styles.logoImage} />
        <ActivityIndicator
          size="large"
          color={colors.primary}
          style={styles.spinner}
        />
      </View>
    );
  }

  return (
    <ConnectionToastsProvider value={{ notifyOfflineSave }}>
      <View style={styles.rootContainer}>
        {/* Mounted here rather than in App.tsx because MainNavigator only
            renders for an authenticated user, which is exactly when a device
            should be ringable. A call can arrive on any screen, so this cannot
            live under Messages. It renders nothing until a call is answered —
            CallKit owns the ringing UI. */}
        <IncomingCallHost />
        {/* What's new once after an update: here, so it is only ever on the main screens. */}
        <WhatsNewLaunchHost />
        <NavigationContainer
          ref={navigationRef}
          onReady={() => {
            setGoLinkNavigationReady(true);
            // The ref first: a waiting tap is opened through it right away.
            setNavigationRef(navigationRef);
            setNoticeTapsReady(true);
            setNavReady(true);
          }}
          linking={{
            prefixes: ['firstline://', 'https://firstline.care'],
            // firstline://go/<id> notice links are handled by GoLinkService and
            // firstline://connect links by AppLinkHost (App.tsx).
            filter: url => !isGoLink(url) && !isHandledAppLink(url),
            config: {
              screens: {
                Home: 'home',
                Messages: 'messages',
                Notifications: 'notifications',
                Dashboard: {
                  path: 'dashboard',
                  screens: {
                    PatientDashboard: 'patients',
                    PatientChart: 'patient/:patientId',
                    // Surgery module links: they stay, and open the gated screens, which show
                    // the switched-off screen while the module is off (org-modules D10).
                    MyCases: 'my-cases',
                    TheatreList: 'theatre-list/:missionId',
                  },
                },
                Profile: 'profile',
                ...(user.isAdmin && { Admin: 'admin' }),
              },
            },
          }}

        >
          <Tab.Navigator
            initialRouteName="Home"
            tabBar={props => <NavigationBar {...props} />}
            screenOptions={{
              // Active tab in the theme's primary (one greyscale theme, Phase 7), not the role colour.
              // NavigationBar draws inactive tabs in textSecondary.
              headerShown: false,
              ...(isTablet && { tabBarPosition: 'left' }),
            }}
          >
            <Tab.Screen
              name="Home"
              component={HomeTab}
              options={{
                tabBarLabel: 'Home',
                tabBarIcon: ({ color, size }) => <Home size={size} color={color} />,
              }}
            />

            <Tab.Screen
              name="Messages"
              component={MessagesScreen}
              options={{
                tabBarLabel: 'Messages',
                tabBarIcon: ({ color, size }) => (
                  <MessageCircle size={size} color={color} />
                ),
              }}
            />

            <Tab.Screen
              name="Notifications"
              component={NotificationsScreen}
              options={{
                tabBarLabel: 'Notifications',
                tabBarIcon: ({ color, size }) => <Bell size={size} color={color} />,
                tabBarBadge: unreadCount > 0 ? unreadCount : undefined,
              }}
            />

            <Tab.Screen
              name="Dashboard"
              component={DashboardTab}
              options={{
                tabBarLabel: 'Dashboard',
                tabBarIcon: ({ color, size }) => (
                  <Grid3x3 size={size} color={color} />
                ),
              }}
            />

            <Tab.Screen
              name="Profile"
              component={ProfileTab}
              options={{
                tabBarLabel: 'Profile',
                tabBarIcon: ({ color, size }) => <User size={size} color={color} />,
              }}
            />

            {user.isAdmin && (
              <Tab.Screen
                name="Admin"
                component={AdminTab}
                options={{
                  tabBarLabel: 'Admin',
                  tabBarIcon: ({ color, size }) => (
                    <Shield size={size} color={color} />
                  ),
                }}
              />
            )}
          </Tab.Navigator>
        </NavigationContainer>
        <ConnectionStatusOverlay />
      </View>

    </ConnectionToastsProvider>
  );
};

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoImage: {
    width: 80,
    height: 80,
    borderRadius: 20,
    marginBottom: 20,
  },
  spinner: {
    marginTop: 10,
  },
});
