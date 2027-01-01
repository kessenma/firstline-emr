// apps/mobile/src/components/admin/sections/notifications/UserNotificationsPanel.tsx
//
// Admin › Notifications › By person: each notification a person received and whether they
// read it, with the web's person and type filters and paging, as cards (D13). Read from the
// server only (D6). Notifications can name patients: NotificationsView holds the screen
// protection while this list shows (D11).

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, Circle, RefreshCw, UserRound } from 'lucide-react-native';
import { accountTypeWord } from '@firstline/shared/patient';
import type { AdminNotification as UserNotificationRow } from '@firstline/shared/admin';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { categoryWord, noticeTime, USER_NOTIFICATION_TYPES } from '../../../../utils/admin/notificationsAdmin';
import { spacing } from '../../../../utils/theme';
import type { AdminUserNotificationsViewModel } from '../../../../viewModels/admin/useAdminUserNotificationsViewModel';
import { EmptyState, LoadingState } from '../../shared';
import { Button } from '../../../ui/Button';
import { ChoiceRow, LoadMore, OnlineProblem, PartCard, partStyles } from './NotificationParts';
import { PersonPicker } from './PersonPicker';

function UserRow({ n }: { n: UserNotificationRow }) {
  const colors = useThemeColors();
  const ReadIcon = n.read ? CheckCircle2 : Circle;
  const kind = [accountTypeWord(n.recipient?.accountType), n.specialty && n.specialty !== 'Unknown' ? n.specialty : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={[partStyles.item, { borderColor: colors.border, backgroundColor: colors.background }]}>
      <View style={partStyles.row}>
        <Text style={[partStyles.strong, styles.grow, { color: colors.text }]} numberOfLines={1}>
          {n.recipient?.name}
        </Text>
        <ReadIcon size={14} color={n.read ? colors.success : colors.textSecondary} />
        <Text style={[partStyles.small, { color: n.read ? colors.success : colors.textSecondary }]}>
          {n.read ? 'Read' : 'Not read'}
        </Text>
      </View>
      {kind ? <Text style={[partStyles.small, { color: colors.textSecondary }]}>{kind}</Text> : null}
      {n.recipient?.email && n.recipient.email !== n.recipient.name ? (
        <Text style={[partStyles.small, { color: colors.textSecondary }]}>{n.recipient.email}</Text>
      ) : null}
      {n.subject ? <Text style={[partStyles.smallStrong, { color: colors.text }]}>{n.subject}</Text> : null}
      <Text style={[partStyles.small, { color: colors.text }]}>{n.message}</Text>
      <Text style={[partStyles.small, { color: colors.textSecondary }]}>
        {categoryWord(n.type)} · {noticeTime(n.createdAt)}
      </Text>
    </View>
  );
}

export function UserNotificationsPanel({ vm }: { vm: AdminUserNotificationsViewModel }) {
  const colors = useThemeColors();

  return (
    <PartCard
      title="Notifications by person"
      icon={UserRound}
      note="What each person received, and whether they read it."
      right={
        <Button
          variant="ghost"
          size="icon-sm"
          icon={RefreshCw}
          accessibilityLabel="Refresh notifications by person"
          onPress={() => void vm.reload()}
        />
      }
    >
      <PersonPicker label="Person" person={vm.person} onChoose={vm.choosePerson} />
      <ChoiceRow
        label="Type"
        choices={USER_NOTIFICATION_TYPES}
        value={vm.type ?? 'all'}
        onChange={v => vm.setType(v === 'all' ? null : v)}
      />

      {vm.isLoading ? (
        <LoadingState message="Loading notifications..." size="small" />
      ) : vm.error && vm.items.length === 0 ? (
        <OnlineProblem error={vm.error} offline={vm.offline} onRetry={() => void vm.reload()} />
      ) : vm.items.length === 0 ? (
        <EmptyState
          icon={UserRound}
          title={vm.person ? `No notifications for ${vm.person.name}` : 'No notifications found'}
          style={styles.empty}
        />
      ) : (
        <View style={partStyles.list}>
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>
            {vm.items.length} of {vm.totalCount}
          </Text>
          {vm.items.map(n => (
            <UserRow key={n.id} n={n} />
          ))}
          {vm.error ? <OnlineProblem error={vm.error} offline={vm.offline} /> : null}
          {vm.hasMore ? <LoadMore loading={vm.isLoadingMore} onPress={() => void vm.loadMore()} /> : null}
        </View>
      )}
    </PartCard>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  empty: {
    flex: 0,
    minHeight: 0,
    paddingVertical: spacing.lg,
  },
});
