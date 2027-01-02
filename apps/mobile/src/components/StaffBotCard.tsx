// apps/mobile/src/components/StaffBotCard.tsx
// "Telegram notices": connect a Telegram account so notices reach the user when
// the app is closed. Same states and wording as the web card
// (apps/web/components/user-profile/StaffBotCard.tsx). Hidden entirely when the
// organization hasn't switched the staff bot on and the user has no link.
//
// variant="waitingRoom" is the compact version for accounts waiting for
// approval: no pause switch, and worded around the approval notice.
import React from 'react';
import {
  ActivityIndicator,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { AlertTriangle, CheckCircle2, Send } from 'lucide-react-native';
import { useThemeColors } from '../contexts/ThemeContext';
import { telegramName, useStaffBot } from '../hooks/useStaffBot';
import { Button } from './ui/Button';
import { ToggleSwitch } from './ui/ToggleSwitch';
import { borderRadius, spacing, typography } from '../utils/theme';
import { fontForWeight } from '../theme/typography';
import { t } from '@firstline/shared/i18n';
import { T } from '@firstline/shared/i18n/react';

interface StaffBotCardProps {
  variant?: 'settings' | 'waitingRoom';
  style?: StyleProp<ViewStyle>;
}

export const StaffBotCard: React.FC<StaffBotCardProps> = ({
  variant = 'settings',
  style,
}) => {
  const colors = useThemeColors();
  const {
    me,
    started,
    message,
    openTelegram,
    start,
    confirm,
    pause,
    disconnect,
    test,
  } = useStaffBot();

  if (!me) return null;
  if (!me.available && !me.link) return null;

  const compact = variant === 'waitingRoom';
  const link = me.link;
  const pending = me.pending;
  const connected = link && (link.status === 'active' || link.status === 'paused');
  const broken = link && (link.status === 'blocked' || link.status === 'needs_relink');

  const description = compact
    ? t('Get told on Telegram when your account is approved.')
    : t('Get short notices in Telegram when the app is closed. They follow the settings below.');
  const botNote = me.botUsername
    ? ' ' + t('The bot is @{bot}; it never asks for passwords or codes.', { bot: me.botUsername })
    : '';

  const muted = { color: colors.textSecondary };
  const claimedName = pending?.claimedBy ? telegramName(pending.claimedBy) : '';
  const codeShown = started ? `${started.code.slice(0, 4)} ${started.code.slice(4)}` : '';

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
        style,
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.iconContainer, { backgroundColor: colors.primary + '15' }]}>
          <Send size={20} color={colors.primary} strokeWidth={2} />
        </View>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: colors.text }]}>Telegram notices</Text>
          <Text style={[styles.small, muted]}>
            {description}
            {botNote}
          </Text>
        </View>
      </View>

      {/* Waiting for "that's me" */}
      {pending?.claimedBy && (
        <View style={[styles.box, { backgroundColor: colors.surfaceSecondary }]}>
          <Text style={[styles.body, { color: colors.text }]}>
            <T>Connect Telegram account{' '}
            <Text style={styles.bold}>{claimedName}</Text>?</T>
          </Text>
          <View style={styles.row}>
            <Button
              size="sm"
              disabled={confirm.isPending}
              onPress={() => confirm.mutate({ tokenId: pending.tokenId, accept: true })}
            >
              Yes, that's me
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={confirm.isPending}
              onPress={() => confirm.mutate({ tokenId: pending.tokenId, accept: false })}
            >
              Not me
            </Button>
          </View>
        </View>
      )}

      {/* Link opened, waiting for Start in Telegram */}
      {!pending?.claimedBy && started && (
        <View style={[styles.box, { backgroundColor: colors.surfaceSecondary }]}>
          <Text style={[styles.body, { color: colors.text }]}>
            Press Start in Telegram, then come back here.
          </Text>
          <View style={styles.row}>
            <Button size="sm" onPress={() => void openTelegram(started.deepLink)}>
              Open Telegram
            </Button>
          </View>
          <Text style={[styles.small, muted]}>
            <T>No link? Send this code to the bot:{' '}
            <Text style={[styles.code, { color: colors.text }]}>
              {codeShown}
            </Text></T>
          </Text>
          <View style={styles.row}>
            <ActivityIndicator size="small" color={colors.textSecondary} />
            <Text style={[styles.small, muted]}>Waiting for Telegram…</Text>
          </View>
        </View>
      )}

      {!pending?.claimedBy && !started && pending && !link && (
        <Text style={[styles.small, muted]}>
          <T>A connection was started but not finished.{' '}
          <Text
            style={[styles.linkText, { color: colors.primary }]}
            onPress={() => start.mutate()}
          >
            Start again
          </Text></T>
        </Text>
      )}

      {/* Connected */}
      {connected && (
        <View style={styles.section}>
          <View style={styles.row}>
            <CheckCircle2 size={16} color={colors.success} />
            <Text style={[styles.body, styles.flex, { color: colors.text }]}>
              {link.status === 'paused' ? t('Connected as {name} (paused)', { name: telegramName(link) }) : t('Connected as {name}', { name: telegramName(link) })}
            </Text>
          </View>
          {!compact && (
            <View style={styles.switchRow}>
              <Text style={[styles.body, { color: colors.text }]}>
                Pause Telegram notices
              </Text>
              <ToggleSwitch
                value={link.status === 'paused'}
                disabled={pause.isPending}
                onValueChange={paused => pause.mutate(paused)}
              />
            </View>
          )}
          <View style={styles.row}>
            <Button
              size="sm"
              variant="outline"
              disabled={test.isPending}
              onPress={() => test.mutate()}
            >
              Send test
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={disconnect.isPending}
              onPress={() => disconnect.mutate()}
            >
              Disconnect
            </Button>
          </View>
        </View>
      )}

      {/* Broken link */}
      {broken && (
        <View
          style={[
            styles.box,
            { backgroundColor: colors.warning + '15', borderColor: colors.warning, borderWidth: 1 },
          ]}
        >
          <View style={styles.row}>
            <AlertTriangle size={16} color={colors.warningDark} />
            <Text style={[styles.body, styles.flex, { color: colors.warningDark }]}>
              {link.status === 'blocked'
                ? 'Telegram notices stopped: the bot is blocked in Telegram. Unblock it there, or connect again.'
                : 'Telegram notices stopped: this connection no longer works. Connect again.'}
            </Text>
          </View>
          {me.available && (
            <View style={styles.row}>
              <Button size="sm" disabled={start.isPending} onPress={() => start.mutate()}>
                Connect again
              </Button>
            </View>
          )}
        </View>
      )}

      {/* Not connected */}
      {!link && !started && !pending && me.available && (
        <View style={styles.row}>
          <Button size="sm" disabled={start.isPending} onPress={() => start.mutate()}>
            Connect Telegram
          </Button>
        </View>
      )}

      {message && <Text style={[styles.small, muted]}>{message}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    gap: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.full,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerText: {
    flex: 1,
    marginLeft: spacing.md,
  },
  title: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
    marginBottom: 2,
  },
  box: {
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  section: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  flex: {
    flex: 1,
  },
  body: {
    fontSize: typography.fontSize.sm,
  },
  small: {
    fontSize: typography.fontSize.xs,
  },
  bold: {
    fontWeight: typography.fontWeight.semibold,
  },
  code: {
    ...fontForWeight('mono', 600),
  },
  linkText: {
    textDecorationLine: 'underline',
  },
});
