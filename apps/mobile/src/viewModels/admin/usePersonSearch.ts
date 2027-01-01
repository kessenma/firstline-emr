// apps/mobile/src/viewModels/admin/usePersonSearch.ts
//
// Find a person by name or email among the accounts already synced to an admin's phone, for
// the notification filters that take a person (the web asks for a user id typed in; D13). Two
// letters or more; up to eight matches.

import { useMemo, useState } from 'react';
import { usePowerSync, usePowerSyncQuery } from '../../hooks/powersync';
import { personName } from '../../utils/admin/notificationsAdmin';

export interface PersonChoice {
  id: string;
  name: string;
  email: string;
}

interface PersonRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
}

const PEOPLE_SQL = `
  SELECT id, first_name, last_name, email
  FROM users
  WHERE first_name LIKE ? OR last_name LIKE ? OR email LIKE ?
     OR (first_name || ' ' || last_name) LIKE ?
  ORDER BY first_name, last_name
  LIMIT 8
`;

export interface PersonSearch {
  search: string;
  setSearch: (text: string) => void;
  matches: PersonChoice[];
}

export function usePersonSearch(): PersonSearch {
  const [search, setSearch] = useState('');
  const { isInitialized } = usePowerSync();
  const term = search.trim();
  const like = `%${term}%`;
  const query = usePowerSyncQuery<PersonRow>(PEOPLE_SQL, [like, like, like, like], {
    enabled: isInitialized && term.length >= 2,
  });
  const matches = useMemo<PersonChoice[]>(
    () =>
      term.length >= 2
        ? (query.data ?? []).map(r => ({
            id: r.id,
            name: personName(r.first_name, r.last_name, r.email ?? ''),
            email: r.email ?? '',
          }))
        : [],
    [query.data, term],
  );
  return { search, setSearch, matches };
}
