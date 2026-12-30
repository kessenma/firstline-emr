import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { MessagesScreenView } from './messages/MessagesScreenView';
import { useRoute } from '@react-navigation/native';

export default function MessagesScreen() {
  const { user } = useAuth();
  const route = useRoute<any>();
  const openThreadId = route?.params?.openThreadId as string | undefined;
  // A notice's tap (utils/notifications/openTarget.ts): a new `at` per tap, so the same thread
  // opens again after it was closed.
  const openRequest = route?.params?.at as number | undefined;

  if (!user) {
    return null;
  }

  return <MessagesScreenView userId={user.id} openThreadId={openThreadId} openRequest={openRequest} />;
}
