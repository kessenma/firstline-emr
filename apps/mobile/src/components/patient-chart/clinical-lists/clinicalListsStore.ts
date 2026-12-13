// apps/mobile/src/components/patient-chart/clinical-lists/clinicalListsStore.ts
// Runs a planned list write against the phone's local PowerSync database. PowerSync queues
// the change (ps_crud) and uploads it when the phone is online; the chart re-renders from the
// local table straight away, so writes work offline.
import { PowerSyncService } from '../../../services/powersync/PowerSyncService';
import type { LocalStatement } from './clinicalListsLogic';

export type RunLocalStatement = (statement: LocalStatement) => Promise<void>;

export const runLocalStatement: RunLocalStatement = async (statement) => {
  await PowerSyncService.getInstance().execute(statement.sql, statement.params);
};
