// apps/mobile/src/components/org/ServerConfirmCard.tsx
//
// "Is this your organization?" before signing in to a server (organization sign-in plan,
// D2): logo, name and, large, the address. A look-alike server can copy any name and logo;
// the address is what tells them apart.

import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { TriangleAlert } from 'lucide-react-native';
import { OrgLogo } from './OrgLogo';
import { Button, buttonContentColor } from '../ui/Button';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../utils/theme';
import { APP_LOGO_SIZE, resolveServerUrl } from '../../utils/orgProfile';
import { hostLabel } from '../../utils/serverAddress';
import { checkedServerName } from '../../utils/serverCheck';
import type { UsableServer } from '../../services/ServerSwitchService';

interface ServerConfirmCardProps {
  server: UsableServer;
  /** Shown above the buttons, e.g. "You'll be signed out of Clinic A." */
  warning?: string | null;
  /**
   * The server is a demo (its profile says so): its one-line notice, shown in place of the
   * "check that this is your organization's address" line.
   */
  demoNotice?: string | null;
  continueLabel?: string;
  changeLabel?: string;
  busy?: boolean;
  onContinue: () => void;
  onChange: () => void;
  /**
   * A second way in, under the main button: an outline button with one line saying what it is
   * (a demo's "Enter as a doctor"). Absent: the card has its two buttons, as always.
   */
  secondEntry?: ServerConfirmSecondEntry | null;
}

export interface ServerConfirmSecondEntry {
  label: string;
  /** One plain line under the button. */
  note: string;
  onPress: () => void;
  /** True while this entry is the one running: its button shows the spinner, not the main one. */
  busy?: boolean;
}

export const ServerConfirmCard: React.FC<ServerConfirmCardProps> = ({
  server,
  warning,
  demoNotice,
  continueLabel = 'Continue',
  changeLabel = 'Change',
  busy = false,
  onContinue,
  onChange,
  secondEntry,
}) => {
  const colors = useThemeColors();
  const profile = server.kind === 'firstline' ? server.profile : null;
  const logoUri =
    profile?.logoUrls ? resolveServerUrl(server.baseUrl, profile.logoUrls[APP_LOGO_SIZE]) : null;
  const name = checkedServerName(server);
  const insecure = /^http:/i.test(server.baseUrl);
  // While something runs every button is off; the spinner shows on the one that was tapped.
  const disabled = busy || !!secondEntry?.busy;
  const mainBusy = busy && !secondEntry?.busy;

  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
      accessibilityLabel={`${name}, ${hostLabel(server.baseUrl)}`}
    >
      <OrgLogo uri={logoUri} label={name} size={64} style={styles.logo} />
      <Text style={[styles.name, { color: colors.textSecondary }]} numberOfLines={2}>
        {name}
      </Text>
      <Text
        style={[styles.address, { color: colors.text }]}
        numberOfLines={2}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        selectable
      >
        {hostLabel(server.baseUrl)}
      </Text>
      {insecure && (
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Not encrypted (http). Only for a server on your own network.
        </Text>
      )}
      {demoNotice ? (
        <Text style={[styles.demoNotice, { color: colors.text, borderColor: colors.border }]}>
          {demoNotice}
        </Text>
      ) : (
        <Text style={[styles.note, { color: colors.textSecondary }]}>
          Check that this is your organization's address before you sign in.
        </Text>
      )}

      {warning ? (
        <View style={[styles.warning, { borderColor: colors.warning }]}>
          <TriangleAlert size={16} color={colors.warning} />
          <Text style={[styles.warningText, { color: colors.text }]}>{warning}</Text>
        </View>
      ) : null}

      <Button variant="teal" size="lg" onPress={onContinue} disabled={disabled} style={styles.button}>
        {mainBusy ? (
          <ActivityIndicator color={buttonContentColor('teal', colors, true)} />
        ) : (
          <Text style={[styles.continueText, { color: buttonContentColor('teal', colors, disabled) }]}>
            {continueLabel}
          </Text>
        )}
      </Button>
      {secondEntry ? (
        <View style={styles.second} testID="server-confirm-second-entry">
          <Button
            variant="tealOutline"
            size="lg"
            onPress={secondEntry.onPress}
            disabled={disabled}
            style={styles.secondButton}
          >
            {secondEntry.busy ? (
              <ActivityIndicator color={buttonContentColor('tealOutline', colors, true)} />
            ) : (
              <Text
                style={[styles.continueText, { color: buttonContentColor('tealOutline', colors, disabled) }]}
              >
                {secondEntry.label}
              </Text>
            )}
          </Button>
          <Text style={[styles.secondNote, { color: colors.textSecondary }]}>{secondEntry.note}</Text>
        </View>
      ) : null}
      <Button variant="ghost" onPress={onChange} disabled={disabled} style={styles.button}>
        <Text style={[styles.changeText, { color: colors.textSecondary }]}>{changeLabel}</Text>
      </Button>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    alignItems: 'center',
    padding: spacing.xl,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    gap: spacing.sm,
  },
  logo: {
    marginBottom: spacing.sm,
  },
  name: {
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.medium,
    textAlign: 'center',
  },
  address: {
    fontSize: typography.fontSize.xxxl,
    fontWeight: typography.fontWeight.bold,
    textAlign: 'center',
  },
  note: {
    fontSize: typography.fontSize.sm,
    textAlign: 'center',
  },
  demoNotice: {
    fontSize: typography.fontSize.base,
    textAlign: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginTop: spacing.sm,
    alignSelf: 'stretch',
  },
  warning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginTop: spacing.sm,
    alignSelf: 'stretch',
  },
  warningText: {
    flex: 1,
    fontSize: typography.fontSize.base,
  },
  button: {
    alignSelf: 'stretch',
    marginTop: spacing.xs,
  },
  second: {
    alignSelf: 'stretch',
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  secondButton: {
    alignSelf: 'stretch',
  },
  secondNote: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.35),
    textAlign: 'center',
  },
  continueText: {
    color: '#fff',
    fontSize: typography.fontSize.md,
    fontWeight: typography.fontWeight.semibold,
  },
  changeText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
});

export default ServerConfirmCard;
