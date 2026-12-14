// apps/mobile/src/components/patient-chart/visits/visitsStore.ts
// Runs planned visit and vitals writes against the phone's local PowerSync database, in one
// write transaction (a new visit and its readings land together or not at all). PowerSync
// queues the changes (ps_crud) in order, visit first, and uploads them when the phone is online.
import { PowerSyncService } from '../../../services/powersync/PowerSyncService';
import type { LocalStatement } from './visitsLogic';

export type RunVisitStatements = (statements: LocalStatement[]) => Promise<void>;

export const runVisitStatements: RunVisitStatements = async (statements) => {
  const service = PowerSyncService.getInstance();
  const db = service.getDatabase();
  if (!db) throw new Error('the local database is not open yet');
  await db.writeTransaction(async (tx) => {
    for (const s of statements) await tx.execute(s.sql, s.params);
  });
};
