// apps/mobile/src/components/AppLinkHost.tsx
//
// Handles firstline://connect?server=… links (organization sign-in plan, Phase B), from a
// cold start (Linking.getInitialURL) and while running ("url" events). Mounted in App.tsx
// for signed-out and signed-in states alike, unlike MainNavigator (signed in only).
//
//   not signed in                → the first-open screen with that server's confirm card
//   signed in to the same server → "Already connected to <org>"
//   signed in to another server  → confirm card saying you'll be signed out, then the
//                                  unsent-changes step (D3), then the switch
//   malformed                    → a short message, nothing else
// Never switches silently. Links this doesn't recognize are left to React Navigation.

import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { useThemeColors } from '../contexts/ThemeContext';
import { useOptionalToast } from '../hooks/useToast';
import { useOrgProfile } from '../hooks/useOrgProfile';
import { useServerCheck } from '../hooks/useServerCheck';
import { ServerConfirmCard } from './org/ServerConfirmCard';
import { Button } from './ui/Button';
import { getActiveBaseUrl } from '../config';
import { switchToServer } from '../services/ServerSwitchService';
import { parseAppLink } from '../utils/appLinks';
import { hostLabel, isSameServer } from '../utils/serverAddress';
import { spacing, borderRadius, typography } from '../utils/theme';
import { t } from '@firstline/shared/i18n';

interface AppLinkHostProps {
  /** Session restore finished: links can be acted on. Until then they wait. */
  ready: boolean;
  signedIn: boolean;
  /** Not signed in: show the first-open screen with this server's confirm card. */
  onConnectWhileSignedOut: (server: string) => void;
}

// getInitialURL keeps returning the launch link for the life of the process: take it once.
let initialUrlTaken = false;

export const AppLinkHost: React.FC<AppLinkHostProps> = ({
  ready,
  signedIn,
  onConnectWhileSignedOut,
}) => {
  const colors = useThemeColors();
  const { logout } = useAuth();
  const toast = useOptionalToast()?.toast;
  const org = useOrgProfile();
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const { state, check, reset } = useServerCheck();

  useEffect(() => {
    const sub = Linking.addEventListener('url', ({ url }) => setPendingUrl(url));
    if (!initialUrlTaken) {
      initialUrlTaken = true;
      Linking.getInitialURL()
        .then((url) => {
          if (url) setPendingUrl(url);
        })
        .catch(() => {});
    }
    return () => sub.remove();
  }, []);

  const notify = useCallback(
    (title: string, description?: string, destructive = false) => {
      if (toast) {
        toast({ title, description, variant: destructive ? 'destructive' : 'default' });
      } else {
        Alert.alert(title, description);
      }
    },
    [toast],
  );

  useEffect(() => {
    if (!ready || !pendingUrl) return;
    const url = pendingUrl;
    setPendingUrl(null);

    const link = parseAppLink(url);
    if (!link) return; // Not a link this host handles.
    if (link.type === 'invalid') {
      notify("Can't use this link", link.reason, true);
      return;
    }
    if (!signedIn) {
      onConnectWhileSignedOut(link.server);
      return;
    }
    if (isSameServer(link.server, getActiveBaseUrl())) {
      notify(`Already connected to ${org.displayName}`, hostLabel(link.server));
      return;
    }
    setTarget(link.server);
    void check(link.server);
  }, [ready, pendingUrl, signedIn, onConnectWhileSignedOut, notify, org.displayName, check]);

  const close = () => {
    setTarget(null);
    reset();
  };

  const handleSwitch = async () => {
    if (state.status !== 'usable') return;
    setSwitching(true);
    try {
      const switched = await switchToServer(state.server, { signOut: logout });
      if (switched) close();
    } catch (error) {
      console.error('[AppLinkHost] Switch failed:', error);
      Alert.alert('Could not switch', 'Something went wrong. Try again.');
    } finally {
      setSwitching(false);
    }
  };

  return (
    <Modal visible={!!target} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <ScrollView contentContainerStyle={styles.center}>
          {state.status === 'usable' ? (
            <ServerConfirmCard
              server={state.server}
              warning={`You'll be signed out of ${org.displayName}, and its data is removed from this phone.`}
              continueLabel="Switch and sign out"
              changeLabel="Cancel"
              busy={switching}
              onContinue={handleSwitch}
              onChange={close}
            />
          ) : (
            <View
              style={[styles.panel, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              {state.status === 'problem' ? (
                <>
                  <Text style={[styles.title, { color: colors.text }]}>
                    {target ? hostLabel(target) : ''}
                  </Text>
                  <Text style={[styles.message, { color: colors.textSecondary }]}>
                    {state.message}
                  </Text>
                  <Button variant="outline" onPress={close} style={styles.button}>
                    <Text style={{ color: colors.text }}>Close</Text>
                  </Button>
                </>
              ) : (
                <>
                  <ActivityIndicator color={colors.textSecondary} />
                  <Text style={[styles.message, { color: colors.textSecondary }]}>
                    {t('Checking {host}…', { host: target ? hostLabel(target) : '' })}
                  </Text>
                  <Button variant="ghost" onPress={close} style={styles.button}>
                    <Text style={{ color: colors.textSecondary }}>Cancel</Text>
                  </Button>
                </>
              )}
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  center: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.xl,
  },
  panel: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    alignItems: 'center',
    padding: spacing.xl,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    gap: spacing.md,
  },
  title: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
    textAlign: 'center',
  },
  message: {
    fontSize: typography.fontSize.base,
    textAlign: 'center',
  },
  button: {
    alignSelf: 'stretch',
  },
});

export default AppLinkHost;
