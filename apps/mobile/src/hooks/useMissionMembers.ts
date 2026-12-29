// apps/mobile/src/hooks/useMissionMembers.ts
//
// Current mission memberships from the synced `team_members` rows (utils/missionMembership.ts).
// Every approved account gets the rows (sync rules: staff_directory, case_list, and a demo
// visitor's space); the old `users.missions` copy is not read on the phone any more (PRG9).

import { useMemo } from 'react';
import { usePowerSyncQuery } from './powersync';
import { MISSION_MEMBERS_SQL, membershipByUser } from '../utils/missionMembership';

export interface MissionMembers {
  /** Account id → the missions it is a current member of. */
  byUser: Map<string, string[]>;
  /** The missions of one account ([] when none). */
  missionsOf: (userId: string | null | undefined) => string[];
  loading: boolean;
}

export function useMissionMembers(enabled = true): MissionMembers {
  const query = usePowerSyncQuery<Record<string, unknown>>(MISSION_MEMBERS_SQL, [], { enabled });
  const rows = query.data;
  return useMemo(() => {
    const byUser = membershipByUser(rows);
    return {
      byUser,
      missionsOf: (userId) => (userId ? byUser.get(userId) ?? [] : []),
      loading: query.isLoading,
    };
  }, [rows, query.isLoading]);
}
