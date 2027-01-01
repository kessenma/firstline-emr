// apps/mobile/src/viewModels/admin/useAdminUserNotificationsViewModel.ts
//
// Admin › Notifications › By person: what each person received and whether they read it,
// read page by page from GET /api/admin/GET/user-notifications (the route adminApi's
// getUserNotifications reads), filtered by person and type as on the web. The person is found
// by name with usePersonSearch; the route gets their id, as the web's id field sends it.

import { useCallback, useState } from 'react';
import { getUserNotificationsPage } from '../../utils/admin/notificationsAdminApi';
import type { AdminNotification as UserNotificationRow } from '@firstline/shared/admin';
import { usePagedAdminList, type PagedAdminList } from './usePagedAdminList';
import type { PersonChoice } from './usePersonSearch';

export interface AdminUserNotificationsViewModel extends PagedAdminList<UserNotificationRow> {
  person: PersonChoice | null;
  choosePerson: (person: PersonChoice | null) => void;
  type: string | null;
  setType: (type: string | null) => void;
  resetFilters: () => void;
}

export function useAdminUserNotificationsViewModel(enabled = true): AdminUserNotificationsViewModel {
  const [person, setPerson] = useState<PersonChoice | null>(null);
  const [type, setType] = useState<string | null>(null);

  const fetchPage = useCallback(
    (page: number) => getUserNotificationsPage({ userId: person?.id ?? null, type }, page),
    [person, type],
  );
  const list = usePagedAdminList(fetchPage, enabled);

  const resetFilters = useCallback(() => {
    setPerson(null);
    setType(null);
  }, []);

  return { ...list, person, choosePerson: setPerson, type, setType, resetFilters };
}
