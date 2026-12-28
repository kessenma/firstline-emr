// Docs: https://docs.firstline.care/clinicians/mobile-app/
// apps/mobile/src/services/myCasesStart.ts
// "Peri-Op / In Surgery" on the dashboard (D7): find the patient's nearest planned case on this
// phone (utils/myCases/startChoice.ts) and start it through the start route. The server then
// sets the status, and sync brings it back. Without a case, or without a connection, nothing
// changes and the person is told why.
import { scopeKeyOf, todayIn } from '@firstline/shared/my-cases';
import { powerSyncService } from './powersync/PowerSyncService';
import { caseFromRow, settingsFromRow, type PhoneCase } from '../utils/myCases/rows';
import { caseToStart, outcomeOfStart, NO_CASE_TO_START, type StartOutcome } from '../utils/myCases/startChoice';
import { startCase } from './myCasesApi';

export async function startNearestCase(patientId: string): Promise<StartOutcome> {
  const rows = await powerSyncService.query<Record<string, unknown>>(
    "SELECT * FROM case_list WHERE patient_id = ? AND status = 'planned' AND cancelled_at IS NULL",
    [patientId],
  );
  const cases = rows.map(caseFromRow).filter((c): c is PhoneCase => !!c);
  if (cases.length === 0) return { kind: 'not_started', message: NO_CASE_TO_START };
  const settingsRows = await powerSyncService.query<Record<string, unknown>>('SELECT * FROM mission_case_settings', []);
  const zoneOf = new Map(settingsRows.map((r) => [String(r.scope_key ?? ''), settingsFromRow(r).timeZone]));
  const caseId = caseToStart(cases, patientId, (c) => todayIn(zoneOf.get(scopeKeyOf(c.missionId)) ?? null));
  if (!caseId) return { kind: 'not_started', message: NO_CASE_TO_START };
  const answer = await startCase(caseId);
  return outcomeOfStart(caseId, { status: answer.status, error: answer.error });
}
