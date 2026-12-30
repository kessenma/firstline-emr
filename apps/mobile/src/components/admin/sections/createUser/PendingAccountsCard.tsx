// apps/mobile/src/components/admin/sections/createUser/PendingAccountsCard.tsx
//
// Below Create user: admin-created accounts whose owner has not set them up yet, each with
// "Send follow-up" (a new setup email; the old link stops working). The web shows the same
// card (shared/PendingAdminCreatedUsers.tsx). Closed at first, like the web's; opening it
// loads the list. Admin parity M1b.

import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChevronDown, ChevronUp, MailQuestion } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing, typography, borderRadius, shadows } from '../../../../utils/theme';
import { Button } from '../../../ui/Button';
import { usePendingAdminCreatedViewModel } from '../../../../viewModels/admin/usePendingAdminCreatedViewModel';
import { followUpResultText, pendingAccountLines } from '../../../../utils/admin/userSections';
import type { PendingAdminCreatedUser } from '../../../../types/admin';

const formatTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export function PendingAccountsCard({ refreshKey = 0 }: { refreshKey?: number }) {
  const colors = useThemeColors();
  const { users, loaded, isLoading, error, sendingId, load, sendFollowUp } = usePendingAdminCreatedViewModel();
  const [open, setOpen] = useState(false);

  // Opening loads the list; a new account (refreshKey) reloads an open one.
  const lastKey = useRef(refreshKey);
  useEffect(() => {
    if (!open) return;
    if (!loaded || lastKey.current !== refreshKey) {
      lastKey.current = refreshKey;
      void load();
    }
  }, [open, loaded, refreshKey, load]);

  const askFollowUp = (user: PendingAdminCreatedUser) => {
    const name = `${user.firstName} ${user.lastName}`.trim();
    Alert.alert(
      'Send follow-up?',
      `${name} gets a new setup email at ${user.email}. The link and code in earlier emails stop working.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send',
          onPress: async () => {
            const result = await sendFollowUp(user.id);
            Alert.alert(
              result.ok ? 'Follow-up sent' : 'Follow-up not sent',
              followUpResultText(name, user.email, result.ok, result.ok ? undefined : result.message),
            );
          },
        },
      ],
    );
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, shadows.sm]}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => setOpen(v => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel="Pending admin-created accounts"
      >
        <MailQuestion size={18} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>Pending accounts</Text>
        {loaded && users.length > 0 ? (
          <View style={[styles.badge, { backgroundColor: colors.backgroundSecondary }]}>
            <Text style={[styles.badgeText, { color: colors.text }]}>{users.length}</Text>
          </View>
        ) : null}
        {open ? (
          <ChevronUp size={20} color={colors.textSecondary} />
        ) : (
          <ChevronDown size={20} color={colors.textSecondary} />
        )}
      </TouchableOpacity>

      {open && (
        <View style={styles.body}>
          <Text style={[styles.note, { color: colors.textSecondary }]}>
            Accounts made here whose owner has not set them up yet.
          </Text>

          {isLoading && !loaded ? <ActivityIndicator color={colors.primary} style={styles.spinner} /> : null}

          {error ? (
            <View style={styles.errorBox}>
              <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
              <Button variant="outline" size="sm" onPress={() => void load()}>
                Try again
              </Button>
            </View>
          ) : null}

          {loaded && !error && users.length === 0 ? (
            <Text style={[styles.note, { color: colors.textSecondary }]}>No pending admin-created accounts.</Text>
          ) : null}

          {users.map(user => (
            <View key={user.id} style={[styles.row, { borderTopColor: colors.border }]}>
              <Text style={[styles.name, { color: colors.text }]}>
                {`${user.firstName} ${user.lastName}`.trim()}
              </Text>
              <Text style={[styles.line, { color: colors.textSecondary }]}>{user.email}</Text>
              {pendingAccountLines(user, formatTime).map(line => (
                <Text key={line} style={[styles.line, { color: colors.textSecondary }]}>
                  {line}
                </Text>
              ))}
              <Button
                variant="outline"
                size="sm"
                onPress={() => askFollowUp(user)}
                loading={sendingId === user.id}
                disabled={sendingId !== null}
                style={styles.followUp}
              >
                Send follow-up
              </Button>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: spacing.xl,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    minHeight: 48,
  },
  title: {
    flex: 1,
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  badgeText: {
    fontSize: typography.fontSize.xs,
    lineHeight: Math.round(typography.fontSize.xs * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  body: {
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.base,
    gap: spacing.sm,
  },
  note: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
  },
  spinner: {
    paddingVertical: spacing.sm,
  },
  errorBox: {
    gap: spacing.xs,
    alignItems: 'flex-start',
  },
  errorText: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
  },
  row: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.sm,
    gap: 2,
  },
  name: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  line: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
  },
  followUp: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
  },
});
