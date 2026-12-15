// apps/mobile/src/screens/ServerChoiceScreen.tsx
//
// First open, or "Change" on the sign-in form: which organization's server to sign in to
// (organization sign-in plan, Phase A). One field; the server is checked and confirmed
// (logo, name and the address, large) before the sign-in form. Links
// (firstline://connect?server=…) open this screen with the address filled in and checked.

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { AnimatedGradientBackground } from '../components/ui/AnimatedGradientBackground';
import { Button, buttonContentColor } from '../components/ui/Button';
import { useThemeColors } from '../contexts/ThemeContext';
import { Input } from '../components/ui/Input';
import { ServerConfirmCard } from '../components/org/ServerConfirmCard';
import { useServerCheck } from '../hooks/useServerCheck';
import { switchToServer } from '../services/ServerSwitchService';
import { getRecentServers, isServerChosen } from '../config';
import { hostLabel } from '../utils/serverAddress';
import { palette, brandColors } from '../utils/colors';
import { useAppVersion } from '../hooks/useAppVersion';

interface ServerChoiceScreenProps {
  /** A server was chosen: show the sign-in form. */
  onChosen: () => void;
  /** Back to the sign-in form without changing anything (only when a server is chosen). */
  onCancel?: () => void;
  /** Address from a link: checked at once, then confirmed. */
  initialServer?: string | null;
}

export default function ServerChoiceScreen({
  onChosen,
  onCancel,
  initialServer,
}: ServerChoiceScreenProps) {
  const [address, setAddress] = useState(initialServer ? hostLabel(initialServer) : '');
  const [switching, setSwitching] = useState(false);
  const { state, check, reset } = useServerCheck();
  const { displayVersion } = useAppVersion();
  const recent = useMemo(() => getRecentServers(), []);
  const canCancel = !!onCancel && isServerChosen();

  // A link: check its server right away. Keyed on the address so a second link re-checks.
  useEffect(() => {
    if (!initialServer) return;
    setAddress(hostLabel(initialServer));
    void check(initialServer);
  }, [initialServer, check]);

  const checking = state.status === 'checking';
  const themeColors = useThemeColors();

  const submit = (value: string = address) => {
    if (checking) return;
    void check(value);
  };

  const handleContinue = async () => {
    if (state.status !== 'usable') return;
    setSwitching(true);
    try {
      const switched = await switchToServer(state.server);
      if (switched) onChosen();
    } finally {
      setSwitching(false);
    }
  };

  return (
    <View style={styles.container}>
      <AnimatedGradientBackground />
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          {state.status === 'usable' ? (
            <>
              <Text style={styles.title}>Is this your organization?</Text>
              <ServerConfirmCard
                server={state.server}
                busy={switching}
                onContinue={handleContinue}
                onChange={reset}
              />
            </>
          ) : (
            <View style={styles.form}>
              <Text style={styles.title}>Your organization's address</Text>
              <Text style={styles.subtitle}>
                The address your organization uses for Firstline. If you're not sure, ask them.
              </Text>

              <Input
                placeholder="emr.example.org"
                value={address}
                onChangeText={setAddress}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                keyboardType="url"
                textContentType="URL"
                returnKeyType="go"
                onSubmitEditing={() => submit()}
                editable={!checking}
                placeholderTextColor="rgba(255,255,255,0.35)"
                style={styles.darkInput}
                accessibilityLabel="Your organization's address"
              />

              {state.status === 'problem' && (
                <Text style={styles.problem} accessibilityLiveRegion="polite">
                  {state.message}
                </Text>
              )}

              <Button
                variant="teal"
                size="lg"
                onPress={() => submit()}
                disabled={checking || !address.trim()}
                style={styles.continueButton}
              >
                {checking ? (
                  <ActivityIndicator color={buttonContentColor('teal', themeColors, true)} />
                ) : (
                  <Text
                    style={[
                      styles.buttonText,
                      { color: buttonContentColor('teal', themeColors, !address.trim()) },
                    ]}
                  >
                    Continue
                  </Text>
                )}
              </Button>

              {canCancel && (
                <TouchableOpacity onPress={onCancel} style={styles.cancel} disabled={checking}>
                  <Text style={styles.cancelText}>Back to sign-in</Text>
                </TouchableOpacity>
              )}

              {recent.length > 0 && (
                <View style={styles.recent}>
                  <Text style={styles.recentTitle}>Recent</Text>
                  {recent.map((server) => (
                    <TouchableOpacity
                      key={server.baseUrl}
                      style={styles.recentRow}
                      onPress={() => {
                        setAddress(hostLabel(server.baseUrl));
                        submit(server.baseUrl);
                      }}
                      disabled={checking}
                      accessibilityRole="button"
                      accessibilityLabel={`${server.displayName ?? ''} ${hostLabel(server.baseUrl)}`}
                    >
                      <View style={styles.recentText}>
                        {server.displayName ? (
                          <Text style={styles.recentName} numberOfLines={1}>
                            {server.displayName}
                          </Text>
                        ) : null}
                        <Text style={styles.recentHost} numberOfLines={1}>
                          {hostLabel(server.baseUrl)}
                        </Text>
                      </View>
                      <ChevronRight size={18} color="rgba(255,255,255,0.5)" />
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          )}

          <Text style={styles.versionText}>{displayVersion}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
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
  scrollContent: {
    padding: 24,
    paddingTop: 80,
    paddingBottom: 40,
    flexGrow: 1,
  },
  form: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: brandColors.white,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    color: 'rgba(255,255,255,0.7)',
    marginBottom: 24,
    textAlign: 'center',
  },
  darkInput: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderColor: 'rgba(255,255,255,0.2)',
    color: brandColors.white,
    fontSize: 17,
  },
  problem: {
    marginTop: 10,
    fontSize: 14,
    color: palette.orange[300],
  },
  continueButton: {
    marginTop: 20,
  },
  buttonText: {
    color: brandColors.white,
    fontSize: 16,
    fontWeight: '600',
  },
  cancel: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  cancelText: {
    color: palette.teal[400],
    fontSize: 14,
    fontWeight: '600',
  },
  recent: {
    marginTop: 28,
  },
  recentTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.6)',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    marginBottom: 8,
  },
  recentText: {
    flex: 1,
  },
  recentName: {
    color: brandColors.white,
    fontSize: 15,
    fontWeight: '600',
  },
  recentHost: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 14,
  },
  versionText: {
    textAlign: 'center',
    fontSize: 11,
    color: 'rgba(255,255,255,0.3)',
    marginTop: 24,
  },
});
