// apps/mobile/src/components/ServerSwitcher.tsx
// Settings → Server: point the app at another organization's server (or a new address of
// the same one, e.g. during a migration). Same steps as the first-open screen
// (organization sign-in plan, Phase A): the address is normalized and checked, a confirm
// card shows the organization and the address, unsent changes are dealt with and the local
// database is cleared (D3), then the person is signed out to sign in on the new server.
// The manual PowerSync address stays for servers that don't state their own.

import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { useThemeColors } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { TextInputField } from './form/TextInputField';
import { ServerConfirmCard } from './org/ServerConfirmCard';
import { spacing, borderRadius, typography } from '../utils/theme';
import { chooseServer, getActiveServerInfo, getCustomServer } from '../config';
import { useOrgProfile } from '../hooks/useOrgProfile';
import { useServerCheck } from '../hooks/useServerCheck';
import { switchToServer } from '../services/ServerSwitchService';
import { hostLabel, isSameServer } from '../utils/serverAddress';
import { powersyncAddressProblem } from '../utils/encryptedTransport';
import { fontForWeight } from '../theme/typography';
import { t } from '@firstline/shared/i18n';

interface ServerSwitcherProps {
  /** Called after a server change triggers sign-out (to dismiss the sheet). */
  onClose?: () => void;
}


export const ServerSwitcher: React.FC<ServerSwitcherProps> = ({ onClose }) => {
  const colors = useThemeColors();
  const { logout } = useAuth();
  const org = useOrgProfile();

  // Snapshot the current state once — the component unmounts on a switch.
  const active = useMemo(() => getActiveServerInfo(), []);
  const savedCustom = useMemo(() => getCustomServer(), []);
  const savedOverride =
    active.id === 'custom' && savedCustom?.powersyncUrl ? savedCustom.powersyncUrl : '';

  const [address, setAddress] = useState(hostLabel(active.urls.BASE_URL));
  const [powersyncUrl, setPowersyncUrl] = useState(savedOverride);
  const [error, setError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const { state, check, reset } = useServerCheck();

  const checking = state.status === 'checking';

  const handleCheck = async () => {
    setError(null);
    const powersyncProblem = powersyncAddressProblem(powersyncUrl);
    if (powersyncProblem) {
      setError(powersyncProblem);
      return;
    }
    const result = await check(address);
    if (!result || (result.kind !== 'firstline' && result.kind !== 'firstline_older')) return;

    // Same server: only the PowerSync address can have changed. No sign-out needed.
    if (isSameServer(result.baseUrl, active.urls.BASE_URL)) {
      reset();
      if (powersyncUrl.trim() === savedOverride.trim()) {
        Alert.alert('No change', t('The app already uses {host}.', { host: hostLabel(result.baseUrl) }));
        return;
      }
      chooseServer(result.baseUrl, {
        displayName: result.kind === 'firstline' ? result.profile.displayName : null,
        powersyncOverride: powersyncUrl.trim(),
      });
      Alert.alert('Saved', 'The new PowerSync address is used from your next sign-in.');
    }
  };

  const handleSwitch = async () => {
    if (state.status !== 'usable') return;
    setSwitching(true);
    try {
      const switched = await switchToServer(state.server, {
        signOut: logout,
        powersyncOverride: powersyncUrl.trim(),
      });
      if (switched) onClose?.();
    } catch (e) {
      console.error('[ServerSwitcher] Switch failed:', e);
      Alert.alert('Could not switch', 'Something went wrong. Try again.');
    } finally {
      setSwitching(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Currently connected indicator */}
      <View
        style={[
          styles.currentBanner,
          { backgroundColor: colors.primary + '12', borderColor: colors.border },
        ]}
      >
        <Text style={[styles.currentLabel, { color: colors.textSecondary }]}>CONNECTED TO</Text>
        <Text style={[styles.currentValue, { color: colors.text }]}>{org.displayName}</Text>
        <Text style={[styles.currentHost, { color: colors.text }]}>
          {hostLabel(active.urls.BASE_URL)}
        </Text>
        <Text style={[styles.currentSub, { color: colors.textSecondary }]}>
          sync {active.urls.POWERSYNC_URL}
        </Text>
      </View>

      {state.status === 'usable' ? (
        <ServerConfirmCard
          server={state.server}
          warning={`You'll be signed out of ${org.displayName}, and its data is removed from this phone.`}
          continueLabel="Switch and sign out"
          busy={switching}
          onContinue={handleSwitch}
          onChange={reset}
        />
      ) : (
        <View style={styles.customFields}>
          <TextInputField
            label="Organization's address"
            required
            variant="outlined"
            placeholder="emr.example.org"
            value={address}
            onChangeText={(v) => {
              setAddress(v);
              setError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <TextInputField
            label="PowerSync address (optional)"
            variant="outlined"
            placeholder="https://sync.emr.example.org"
            helperText="Leave blank to use the address the server gives, or a guess"
            value={powersyncUrl}
            onChangeText={setPowersyncUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />

          {(error || state.status === 'problem') && (
            <Text style={[styles.error, { color: colors.error }]}>
              {error ?? (state.status === 'problem' ? state.message : '')}
            </Text>
          )}

          <TouchableOpacity
            style={[
              styles.saveButton,
              { backgroundColor: colors.primary, opacity: checking ? 0.6 : 1 },
            ]}
            onPress={handleCheck}
            disabled={checking || !address.trim()}
            activeOpacity={0.8}
          >
            <Text style={[styles.saveButtonText, { color: colors.background }]}>
              {checking ? 'Checking…' : 'Continue'}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  currentBanner: {
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    gap: 2,
  },
  currentLabel: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.semibold,
    letterSpacing: 0.5,
  },
  currentValue: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  currentHost: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
  },
  currentSub: {
    fontSize: typography.fontSize.xs,
    ...fontForWeight('mono', 400),
  },
  customFields: {
    gap: spacing.sm,
  },
  error: {
    fontSize: typography.fontSize.sm,
  },
  saveButton: {
    paddingVertical: spacing.md,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
});
