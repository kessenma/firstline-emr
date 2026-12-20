// apps/mobile/src/hooks/useAnesthesiaLimits.ts
// The setting behind the local anesthetic limit check (plan D22): which table the organization
// picked, read from the synced `la_limit_tables` (the newest row). No row, or a row without a
// table: the check is off. Only an admin changes it, through the server
// (services/anesthesiaAdminApi.ts); this hook only reads.
//
// The reading lives in utils/anesthesia/limitChoice.ts; the tables and the check itself in
// @firstline/shared/anesthesia (localAnestheticLimits.ts).
import { useMemo } from 'react';
import { usePowerSyncQuery } from './powersync';
import { LIMIT_CHOICES_SQL, type Row } from '../utils/anesthesia/rows';
import { currentLimitChoice, type LimitChoice } from '../utils/anesthesia/limitChoice';
import { activeTable, type LimitSettings, type LimitTable } from '@firstline/shared/anesthesia';

/** The organization's own table is typed by an admin, not on this phone. */
export const OWN_TABLE_SOURCE = "Your organization's own table, typed by an admin.";

export function tableOf(settings: LimitSettings): LimitTable | null {
  const table = activeTable(settings);
  return table && table.id === 'own' ? { ...table, source: OWN_TABLE_SOURCE } : table;
}

export function useLimitSettings(enabled = true): {
  settings: LimitSettings;
  /** The chosen table, or null while the check is off. */
  table: LimitTable | null;
  choice: LimitChoice;
  /** True until the synced rows have been read once. */
  loading: boolean;
} {
  const query = usePowerSyncQuery<Row>(LIMIT_CHOICES_SQL, [], { enabled });
  const choice = useMemo(() => currentLimitChoice(query.data), [query.data]);
  const table = useMemo(() => tableOf(choice.settings), [choice]);
  return { settings: choice.settings, table, choice, loading: enabled && query.data === undefined && !query.error };
}
