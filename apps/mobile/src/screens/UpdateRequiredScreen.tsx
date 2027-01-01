// apps/mobile/src/screens/UpdateRequiredScreen.tsx
//
// The full-screen "Update Firstline" notice (PRG10): the server's sync token route answered that
// this app's build is below its minimum (services/updateRequired.ts). It takes the place of the
// signed-in screens while it holds. Sync stops (App.tsx disconnects it), and nothing on the phone
// is deleted: changes not yet sent stay queued and go out once the updated app syncs.
//
// Why the whole app and not a read-only mode: the app has no read-only mode, and the notice can
// only come from a server the phone has just reached, so the update can be fetched right away.
// A phone that starts without a connection opens as usual and is asked again at its next sync.

import React from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AnimatedGradientBackground } from '../components/ui/AnimatedGradientBackground';
import { Button } from '../components/ui/Button';
import { signInGround as ground } from '../theme/signInGround';
import { OrgLogo } from '../components/org/OrgLogo';
import { useOrgProfile } from '../hooks/useOrgProfile';
import { useAppVersion } from '../hooks/useAppVersion';
import { getActiveBaseUrl } from '../config';
import { hostLabel } from '../utils/serverAddress';
import { typeStyles, fontForWeight } from '../theme/typography';

export const UPDATE_TITLE = 'Update Firstline';
export const UPDATE_SENTENCE =
  'This server needs a newer version of the app before this phone can sync again.';
export const UPDATE_DATA_SENTENCE =
  'Your work stays on this phone. Anything not yet sent goes out after the update.';

/** The line under the button: this build and the build the server needs. */
export function buildNeededLine(displayVersion: string, minimumBuild: number): string {
  return `This phone: ${displayVersion} · needs build ${minimumBuild} or later`;
}

interface UpdateRequiredScreenProps {
  /** The store link the server named (https). */
  updateUrl: string;
  minimumBuild: number;
}

export default function UpdateRequiredScreen({ updateUrl, minimumBuild }: UpdateRequiredScreenProps) {
  const org = useOrgProfile();
  const { displayVersion } = useAppVersion();

  const openStore = () => {
    Linking.openURL(updateUrl).catch(() => {
      // Nothing to open it with: the address stays on screen to type elsewhere.
    });
  };

  return (
    <View style={styles.container} testID="update-required-screen">
      <AnimatedGradientBackground />
      <ScrollView style={styles.overlay} contentContainerStyle={styles.content}>
        <View style={styles.logo}>
          {/* The ground is dark in both appearances: the Firstline mark is drawn light (not by the phone's scheme). */}
          <OrgLogo style={styles.logoImage} color={ground.text} />
        </View>
        <View accessible accessibilityRole="alert" accessibilityLabel={`${UPDATE_TITLE}. ${UPDATE_SENTENCE}`}>
          <Text style={styles.title}>{UPDATE_TITLE}</Text>
          <Text style={styles.sentence}>{UPDATE_SENTENCE}</Text>
        </View>
        <Text style={styles.data}>{UPDATE_DATA_SENTENCE}</Text>
        <Button
          variant="primary"
          surface="dark"
          size="lg"
          onPress={openStore}
          style={styles.button}
          accessibilityLabel="Get the update"
          testID="update-required-open-store"
        >
          Get the update
        </Button>
        <Text style={styles.link} selectable numberOfLines={2}>
          {updateUrl}
        </Text>
        <Text style={styles.server} numberOfLines={2}>
          {org.displayName}
          {' · '}
          <Text style={styles.serverHost}>{hostLabel(getActiveBaseUrl())}</Text>
        </Text>
        <Text style={styles.version}>{buildNeededLine(displayVersion, minimumBuild)}</Text>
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
  title: {
    ...typeStyles.pageTitle,
    color: ground.text,
    textAlign: 'center',
  },
  sentence: {
    ...typeStyles.body,
    marginTop: 12,
    color: ground.text,
    textAlign: 'center',
  },
  data: {
    ...typeStyles.body,
    marginTop: 12,
    color: 'rgba(255,255,255,0.7)',
    textAlign: 'center',
  },
  button: {
    marginTop: 28,
  },
  link: {
    ...typeStyles.caption,
    marginTop: 10,
    color: 'rgba(255,255,255,0.6)',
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
  version: {
    ...typeStyles.caption,
    marginTop: 24,
    color: 'rgba(255,255,255,0.45)',
    textAlign: 'center',
  },
});
