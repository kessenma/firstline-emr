// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/mobile/src/services/drugSheet.ts
// What the phone's drugs sheet screen writes and asks (docs/features/anesthesia/
// drugs-on-a-mission, phase DR3).
//
//   saveSheetRow        runs a save's statements on this phone, in one transaction. The change
//                       is in the upload queue from then on; it is sent when there is a
//                       connection (services/powersync/drugSheetUpload.ts).
//   dismissSheetNote    puts away what the server said about one change of this phone.
//   refreshSheetClashes asks the server for the sheet and keeps the day's lines where two
//                       people changed the same part. The history stays on the server, so a
//                       phone learns those lines only from an answer; without one it shows the
//                       lines it got last, while they are less than a day old.
//
// Nothing here says who may do what, and nothing is worked out of a number.
import type { DrugSheetResponse } from '@firstline/shared/anesthesia';
import { apiClient } from './api';
import { PowerSyncService } from './powersync/PowerSyncService';
import { sheetClashStatements } from '../utils/drugSheet/answers';
import { SHEET_SAID_TABLE, sheetScope, type Statement } from '../utils/drugSheet/rows';

function database() {
  const db = PowerSyncService.getInstance().getDatabase();
  if (!db) throw new Error('The local database is not open yet.');
  return db;
}

async function run(statements: readonly Statement[]): Promise<void> {
  if (statements.length === 0) return;
  await database().writeTransaction(async (tx) => {
    for (const s of statements) await tx.execute(s.sql, s.params as any[]);
  });
}

export async function saveSheetRow(statements: readonly Statement[]): Promise<void> {
  await run(statements);
}

export async function dismissSheetNote(id: string): Promise<void> {
  await run([{ sql: `DELETE FROM ${SHEET_SAID_TABLE} WHERE id = ?`, params: [id] }]);
}

/** True when the server answered and its lines are kept. Never throws. */
export async function refreshSheetClashes(missionId: string | null): Promise<boolean> {
  try {
    const res = await apiClient.get<DrugSheetResponse>(`/api/anesthesia/drug-sheet?missionId=${encodeURIComponent(missionId ?? 'org')}`);
    if (res.status < 200 || res.status >= 300 || !res.data || !Array.isArray(res.data.rows)) return false;
    await run(sheetClashStatements(sheetScope(missionId), res.data.rows, new Date().toISOString()));
    return true;
  } catch {
    return false;
  }
}
