// Docs: https://docs.firstline.care/self-hosting/mobile-app/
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
import { DEMO_SERVER_URL, getRecentServers, isServerChosen } from '../config';
import { hostLabel } from '../utils/serverAddress';
import { demoInfoOf } from '../utils/orgProfile';
import { demoStartAfterContinue } from '../utils/demoEntry';
import { DEMO_UNAVAILABLE_MESSAGE } from '../utils/demoBlocked';
import { palette, brandColors } from '../utils/colors';
import { useAppVersion } from '../hooks/useAppVersion';

/**
 * What comes after choosing a demo server: 'panel' shows the sign-in screen's demo panel,
 * where the entry asks its questions (a demo whose profile has `demo.entry`); 'enter' goes
 * straight in (a demo from before that); 'account' shows the sign-in form (for someone who
 * has an account on the demo server). Undefined for every other server.
 */
export type DemoStart = 'panel' | 'enter' | 'account';

interface ServerChoiceScreenProps {
  /** A server was chosen: show the sign-in form (or enter the demo, see DemoStart). */
  onChosen: (demoStart?: DemoStart) => void;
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
  // "Try the demo" was tapped: only a server that says it is a demo will do.
  const [viaDemoLink, setViaDemoLink] = useState(false);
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

  // A demo is a server whose profile says so (never its address). Typing a demo server's
  // address by hand leads to the same card as the link.
  const checkedDemo =
    state.status === 'usable' && state.server.kind === 'firstline'
      ? demoInfoOf(state.server.profile)
      : null;
  // The link asked for the demo and didn't get one: the server is down, or it answers
  // without `demo` in its profile. Nothing is switched.
  const demoUnavailable =
    viaDemoLink && (state.status === 'problem' || (state.status === 'usable' && !checkedDemo));
  const confirming = state.status === 'usable' && !demoUnavailable;

  const submit = (value: string = address) => {
    if (checking) return;
    setViaDemoLink(false);
    void check(value);
  };

  /** The same check and confirm card as a typed address, for the demo's address. */
  const tryDemo = () => {
    if (checking) return;
    setViaDemoLink(true);
    void check(DEMO_SERVER_URL);
  };

  const backToAddress = () => {
    setViaDemoLink(false);
    reset();
  };

  const handleContinue = async (demoStart?: DemoStart) => {
    if (state.status !== 'usable') return;
    setSwitching(true);
    try {
      const switched = await switchToServer(state.server);
      if (switched) onChosen(checkedDemo ? (demoStart ?? demoStartAfterContinue(checkedDemo)) : undefined);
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
          {state.status === 'usable' && confirming ? (
            <>
              <Text style={styles.title}>
                {checkedDemo ? 'Try the demo' : 'Is this your organization?'}
              </Text>
              <ServerConfirmCard
                server={state.server}
                demoNotice={checkedDemo?.notice}
                busy={switching}
                onContinue={() => handleContinue()}
                onChange={backToAddress}
              />
              {checkedDemo && (
                <TouchableOpacity
                  onPress={() => handleContinue('account')}
                  style={styles.demoLink}
                  disabled={switching}
                  accessibilityRole="link"
                >
                  <Text style={styles.demoLinkText}>Sign in with an account instead</Text>
                </TouchableOpacity>
              )}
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

              {demoUnavailable ? (
                <Text style={styles.problem} accessibilityLiveRegion="polite">
                  {DEMO_UNAVAILABLE_MESSAGE}
                </Text>
              ) : state.status === 'problem' ? (
                <Text style={styles.problem} accessibilityLiveRegion="polite">
                  {state.message}
                </Text>
              ) : null}

              <Button
                variant="teal"
                size="lg"
                onPress={() => submit()}
                disabled={checking || !address.trim()}
                style={styles.continueButton}
              >
                {checking && !viaDemoLink ? (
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

              {/* Small and secondary on purpose: the app is for organizations, the demo is
                  a way to look around (demo contract, section 6). */}
              <TouchableOpacity
                onPress={tryDemo}
                style={styles.demoLink}
                disabled={checking}
                accessibilityRole="link"
              >
                <Text style={styles.demoLinkText}>
                  {checking && viaDemoLink ? 'Opening the demo…' : 'Try the demo'}
                </Text>
              </TouchableOpacity>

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
  demoLink: {
    alignSelf: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginTop: 4,
  },
  demoLinkText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 14,
    textDecorationLine: 'underline',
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
