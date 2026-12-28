// apps/mobile/src/services/myCasesStart.ts
// "Peri-Op / In Surgery" on the dashboard (D7, Q26): start the patient's case of today, or make
// one and start it, through POST /api/my-cases/patients/{id}/start. The server then sets the
// status, and sync brings it back. Without a connection nothing changes and the person is told.
import type { StartTodayResponse } from '@firstline/shared/my-cases';
import { outcomeOfStart, type StartOutcome } from '../utils/myCases/startChoice';
import { startToday } from './myCasesApi';

export async function startTodaysCase(patientId: string): Promise<StartOutcome> {
  const answer = await startToday(patientId);
  return outcomeOfStart({ status: answer.status, error: answer.error, data: answer.data as Partial<StartTodayResponse> | undefined });
}
