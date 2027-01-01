import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { MessagesScreenView } from './messages/MessagesScreenView';
import { useNavigation, useRoute } from '@react-navigation/native';

export default function MessagesScreen() {
  const { user } = useAuth();
  const route = useRoute<any>();
  const openThreadId = route?.params?.openThreadId as string | undefined;
  // A notice's tap (utils/notifications/openTarget.ts): a new `at` per tap, so the same thread
  // opens again after it was closed.
  const openRequest = route?.params?.at as number | undefined;
  const fromNotification = !!route?.params?.fromNotification;
  const navigation = useNavigation<any>();
  // Back from a thread a notice opened returns to Notifications (notification taps D7); the
  // request is cleared so the Messages tab shows its list next time.
  const leaveToNotifications = React.useCallback(() => {
    navigation.setParams({ openThreadId: undefined, fromNotification: undefined, at: undefined });
    navigation.navigate('Notifications');
  }, [navigation]);

  if (!user) {
    return null;
  }

  return (
    <MessagesScreenView
      userId={user.id}
      openThreadId={openThreadId}
      openRequest={openRequest}
      fromNotification={fromNotification}
      onLeaveToNotifications={leaveToNotifications}
    />
  );
}
