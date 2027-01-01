// apps/mobile/src/hooks/useRefreshNotificationsOnForeground.ts
// Refetch the notification list and unread counts when the app comes back to
// the foreground. Without Apple push (self-hosted servers) nothing updates the
// badge while the app is closed, and React Query's refetchOnWindowFocus never
// fires in React Native unless focusManager is wired up, which this app
// doesn't do globally.
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { noticeEvents } from '../utils/notifications/noticeEvents';

const NOTIFICATION_QUERY_KEYS = [
  ['notifications'],
  ['unreadNotificationCount'],
  ['adminNotifications'],
] as const;

export function useRefreshNotificationsOnForeground(enabled: boolean = true) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    const refresh = () => {
      for (const queryKey of NOTIFICATION_QUERY_KEYS) {
        void queryClient.invalidateQueries({ queryKey: [...queryKey] });
      }
    };
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    // A tapped push marked its notice read: the list and the badge follow.
    const offRead = noticeEvents.onRead(refresh);
    return () => {
      sub.remove();
      offRead();
    };
  }, [enabled, queryClient]);
}
