// apps/mobile/src/navigation/ProfileStackNavigator.tsx
// Profile tab stack: the profile screen and the settings screens opened from it. Settings open
// as screens here rather than as a sheet on top of another sheet (a sheet on a sheet was hard
// to close and could open and close at once on the first launch).
import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import { t } from '@firstline/shared/i18n';
import { useThemeColors } from '../contexts/ThemeContext';
import ProfileScreen from '../screens/ProfileScreen';
import TryDictationScreen from '../screens/user-profile/TryDictationScreen';
import VoiceCommandsScreen from '../screens/user-profile/VoiceCommandsScreen';
import WhatsNewScreen from '../screens/user-profile/WhatsNewScreen';
import { typeStyles } from '../theme/typography';

export type ProfileStackParamList = {
  /**
   * `open`: what a notice asks the profile to show ('twoFactor' or 'missions'); `at`: a new
   * value per tap (utils/notifications/openTarget.ts).
   */
  ProfileMain: { open?: 'twoFactor' | 'missions'; at?: number } | undefined;
  /** Try note dictation without a patient (Profile > AI model downloads > Voice Dictation). */
  TryDictation: undefined;
  /** The person's voice command words (same place, Voice commands). */
  VoiceCommands: undefined;
  /** What's new in this version, and earlier ones (Profile, above the version). */
  WhatsNew: undefined;
};

/** The settings screens a sheet of the profile can open (ModelDownloadsSheet). */
export type ProfileSettingsScreen = Exclude<keyof ProfileStackParamList, 'ProfileMain'>;

const Stack = createStackNavigator<ProfileStackParamList>();

export function ProfileStackNavigator() {
  const colors = useThemeColors();

  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.surface,
          elevation: 0,
          shadowOpacity: 0,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        },
        headerTintColor: colors.text,
        headerTitleStyle: {
          fontSize: typeStyles.sectionTitle.fontSize,
          fontFamily: typeStyles.sectionTitle.fontFamily,
          fontWeight: typeStyles.sectionTitle.fontWeight,
        },
        headerBackTitle: t('Back'),
        cardStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="ProfileMain" component={ProfileScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="TryDictation"
        component={TryDictationScreen}
        options={{ title: t('Try note dictation') }}
      />
      <Stack.Screen
        name="VoiceCommands"
        component={VoiceCommandsScreen}
        options={{ title: t('Voice commands') }}
      />
      <Stack.Screen name="WhatsNew" component={WhatsNewScreen} options={{ title: t("What's new") }} />
    </Stack.Navigator>
  );
}
