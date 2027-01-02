// apps/mobile/src/components/admin/sections/notifications/SentNoticesList.tsx
//
// Admin › Notifications › Sent: the admin notices already sent, from the phone's synced copy
// (admin_notifications), now with what each carried: description, action address, links and
// pictures (F9: the view model had them, the view never showed them). Who received a notice
// is not on phones (notification_recipients isn't synced).

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AlertCircle, Bell, ExternalLink, Image as ImageIcon, Info, RefreshCw } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { noticeTime } from '../../../../utils/admin/notificationsAdmin';
import { openServerLinkOrSay } from '../../../../utils/serverLinks';
import { spacing } from '../../../../utils/theme';
import type { useNotificationsViewModel } from '../../../../viewModels/admin/useNotificationsViewModel';
import { EmptyState, LoadingState } from '../../shared';
import { Button } from '../../../ui/Button';
import { OnlineProblem, PartCard, partStyles } from './NotificationParts';

type NoticeVm = ReturnType<typeof useNotificationsViewModel>;

export function SentNoticesList({ vm }: { vm: NoticeVm }) {
  const colors = useThemeColors();

  const typeColor = (t: string) => (t === 'alert' ? colors.error : t === 'reminder' ? colors.info : colors.primary);
  const TypeIcon = (t: string) => (t === 'alert' ? AlertCircle : t === 'reminder' ? Info : Bell);

  return (
    <PartCard
      title="Sent notifications"
      icon={Bell}
      note="The last 50, kept on this phone. Who received each one is on the web admin."
      right={
        <Button
          variant="ghost"
          size="icon-sm"
          icon={RefreshCw}
          accessibilityLabel="Refresh sent notifications"
          onPress={() => void vm.refreshHistory()}
        />
      }
    >
      {vm.isLoadingHistory ? (
        <LoadingState message="Loading notifications..." size="small" />
      ) : vm.historyError && vm.notifications.length === 0 ? (
        <OnlineProblem error={vm.historyError.message} offline={false} onRetry={() => void vm.refreshHistory()} />
      ) : vm.notifications.length === 0 ? (
        <EmptyState icon={Bell} title="No notifications sent yet" style={styles.empty} />
      ) : (
        <View style={partStyles.list}>
          {vm.notifications.map(n => {
            const Icon = TypeIcon(n.type);
            const color = typeColor(n.type);
            return (
              <View
                key={n.id}
                style={[partStyles.item, styles.item, { borderColor: colors.border, borderLeftColor: color, backgroundColor: colors.background }]}
              >
                <View style={partStyles.row}>
                  <Icon size={16} color={color} />
                  <Text style={[partStyles.smallStrong, styles.type, { color }]}>
                    {n.type.charAt(0).toUpperCase() + n.type.slice(1)}
                  </Text>
                  <Text style={[partStyles.small, { color: colors.textSecondary }]}>{noticeTime(n.createdAt)}</Text>
                </View>
                <Text style={[partStyles.body, { color: colors.text }]}>{n.message}</Text>
                {n.description ? (
                  <Text style={[partStyles.small, { color: colors.text }]}>{n.description}</Text>
                ) : null}
                {n.actionUrl ? (
                  <Text style={[partStyles.small, { color: colors.textSecondary }]}>Opens: {n.actionUrl}</Text>
                ) : null}
                {n.links?.map((link, i) => (
                  <TouchableOpacity
                    key={`${link.url}-${i}`}
                    style={[partStyles.row, styles.link]}
                    onPress={() => void openServerLinkOrSay(link.url)}
                    accessibilityRole="link"
                    accessibilityLabel={`Open link ${link.displayName || link.url}`}
                  >
                    <ExternalLink size={14} color={colors.primary} />
                    <Text style={[partStyles.small, styles.grow, { color: colors.primary }]} numberOfLines={1}>
                      {link.displayName || link.url}
                    </Text>
                  </TouchableOpacity>
                ))}
                {n.images && n.images.length > 0 ? (
                  <View style={partStyles.row}>
                    <ImageIcon size={14} color={colors.textSecondary} />
                    <Text style={[partStyles.small, styles.grow, { color: colors.textSecondary }]} numberOfLines={2}>
                      {n.images.map(img => img.fileName).join(', ')}
                    </Text>
                  </View>
                ) : null}
                {n.senderName ? (
                  <Text style={[partStyles.small, { color: colors.textSecondary }]}>By: {n.senderName}</Text>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </PartCard>
  );
}

const styles = StyleSheet.create({
  item: {
    borderLeftWidth: 4,
  },
  type: {
    flex: 1,
  },
  link: {
    minHeight: 32,
  },
  grow: {
    flex: 1,
  },
  empty: {
    flex: 0,
    minHeight: 0,
    paddingVertical: spacing.lg,
  },
});
