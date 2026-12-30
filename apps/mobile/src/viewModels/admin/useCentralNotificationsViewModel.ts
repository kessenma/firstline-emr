// apps/mobile/src/viewModels/admin/useCentralNotificationsViewModel.ts
//
// Admin › Notifications › Central: every system notification the server made (new patients,
// specialty assignments, messages and alerts), with the web's filters, read page by page from
// GET /api/admin/GET/central-notifications. Online only (D6).

import { useCallback, useState } from 'react';
import { getCentralNotifications } from '../../utils/admin/notificationsAdminApi';
import {
  NO_CENTRAL_FILTERS,
  type CentralNotification,
  type CentralNotificationFilters,
} from '../../utils/admin/notificationsAdmin';
import { usePagedAdminList, type PagedAdminList } from './usePagedAdminList';
import type { PersonChoice } from './usePersonSearch';

export interface CentralNotificationsViewModel extends PagedAdminList<CentralNotification> {
  filters: CentralNotificationFilters;
  setFilter: <K extends keyof CentralNotificationFilters>(key: K, value: CentralNotificationFilters[K]) => void;
  resetFilters: () => void;
  /** The person filter as chosen (its id is `filters.userId`). */
  person: PersonChoice | null;
  choosePerson: (person: PersonChoice | null) => void;
}

export function useCentralNotificationsViewModel(enabled = true): CentralNotificationsViewModel {
  const [filters, setFilters] = useState<CentralNotificationFilters>(NO_CENTRAL_FILTERS);
  const [person, setPerson] = useState<PersonChoice | null>(null);

  const fetchPage = useCallback((page: number) => getCentralNotifications(filters, page), [filters]);
  const list = usePagedAdminList(fetchPage, enabled);

  const setFilter = useCallback(
    <K extends keyof CentralNotificationFilters>(key: K, value: CentralNotificationFilters[K]) => {
      setFilters(prev => (prev[key] === value ? prev : { ...prev, [key]: value }));
    },
    [],
  );
  const resetFilters = useCallback(() => {
    setFilters(NO_CENTRAL_FILTERS);
    setPerson(null);
  }, []);
  const choosePerson = useCallback(
    (next: PersonChoice | null) => {
      setPerson(next);
      setFilter('userId', next?.id ?? null);
    },
    [setFilter],
  );

  return { ...list, filters, setFilter, resetFilters, person, choosePerson };
}
