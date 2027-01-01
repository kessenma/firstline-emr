// apps/mobile/src/screens/AppTooOldScreen.tsx
//
// The one full screen for a server whose data shape number is higher than this app's
// (utils/dataShape.ts; plan docs/features/specialties-and-demo-entry, "Old apps: a clean
// break"). It takes the place of the sign-in form: the server refuses every request of this
// app, so nothing here signs in, asks again or can be closed. The one thing a person can do
// besides updating the app is to choose another server.

import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AnimatedGradientBackground } from '../components/ui/AnimatedGradientBackground';
import { signInGround as ground } from '../theme/signInGround';
import { OrgLogo } from '../components/org/OrgLogo';
import { useOrgProfile } from '../hooks/useOrgProfile';
import { useAppVersion } from '../hooks/useAppVersion';
import { getActiveBaseUrl } from '../config';
import { hostLabel } from '../utils/serverAddress';
import { APP_TOO_OLD_SENTENCE } from '../utils/dataShape';
import { typeStyles, fontForWeight } from '../theme/typography';

/** The sentence in its two parts, as the screen sets them: what is wrong, and what to do. */
export function tooOldParts(sentence: string = APP_TOO_OLD_SENTENCE): { what: string; todo: string } {
  const at = sentence.indexOf('. ');
  if (at < 0) return { what: sentence, todo: '' };
  return { what: sentence.slice(0, at + 1), todo: sentence.slice(at + 2) };
}

interface AppTooOldScreenProps {
  /** Opens "Your organization's address". Absent: the screen offers nothing to tap. */
  onChangeServer?: () => void;
}

export default function AppTooOldScreen({ onChangeServer }: AppTooOldScreenProps) {
  const org = useOrgProfile();
  const { displayVersion } = useAppVersion();
  const { what, todo } = tooOldParts();

  return (
    <View style={styles.container} testID="app-too-old-screen">
      <AnimatedGradientBackground />
      <ScrollView style={styles.overlay} contentContainerStyle={styles.content}>
        <View style={styles.logo}>
          {/* The ground is dark in both appearances: the Firstline mark is drawn light (not by the phone's scheme). */}
          <OrgLogo style={styles.logoImage} color={ground.text} />
        </View>
        {/* One element for a screen reader: the whole sentence, as the server words it. */}
        <View accessible accessibilityRole="alert" accessibilityLabel={APP_TOO_OLD_SENTENCE}>
          <Text style={styles.what}>{what}</Text>
          {todo ? <Text style={styles.todo}>{todo}</Text> : null}
        </View>
        <Text style={styles.server} numberOfLines={2}>
          {org.displayName}
          {' · '}
          <Text style={styles.serverHost}>{hostLabel(getActiveBaseUrl())}</Text>
        </Text>
        {onChangeServer ? (
          <TouchableOpacity
            onPress={onChangeServer}
            style={styles.change}
            accessibilityRole="link"
            accessibilityLabel="Use another server"
          >
            <Text style={styles.changeText}>Use another server</Text>
          </TouchableOpacity>
        ) : null}
        <Text style={styles.version}>{displayVersion}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
    paddingTop: 80,
    paddingBottom: 40,
  },
  logo: {
    marginBottom: 28,
  },
  logoImage: {
    width: 72,
    height: 72,
  },
  what: {
    ...typeStyles.pageTitle,
    color: ground.text,
    textAlign: 'center',
  },
  todo: {
    ...typeStyles.sectionTitle,
    marginTop: 12,
    color: ground.accent,
    textAlign: 'center',
  },
  server: {
    ...typeStyles.body,
    marginTop: 28,
    color: 'rgba(255,255,255,0.7)',
    textAlign: 'center',
  },
  serverHost: {
    ...fontForWeight('sans', 600),
    color: ground.text,
  },
  change: {
    marginTop: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  changeText: {
    ...typeStyles.bodyStrong,
    color: ground.accent,
    textDecorationLine: 'underline',
  },
  version: {
    ...typeStyles.caption,
    marginTop: 24,
    color: 'rgba(255,255,255,0.3)',
    textAlign: 'center',
  },
});
