// apps/mobile/src/utils/dashboardRow.ts
//
// Where a dashboard edit (status, priority, hospital, dashboard notes) is written on this
// phone. A phone holds the full chart row (`patients`) only for the charts its person may open,
// and a slim list row (`patient_list`) for every patient (schema note on `patient_list`). An
// edit goes to the chart row when the phone holds it, else to the list row; both upload as a
// patient update (uploadRoutes.ts). Writing `patients` for a chart the phone doesn't hold would
// change nothing and send nothing.
// TABLES.PATIENTS / TABLES.PATIENT_LIST (db/powerSyncSchema.ts), spelled out so this file loads
// without the PowerSync native module (jest).
const PATIENTS = 'patients';
const PATIENT_LIST = 'patient_list';

export type DashboardRowTable = typeof PATIENTS | typeof PATIENT_LIST;

type Query = (sql: string, params: unknown[]) => Promise<unknown[]>;
type Update = (table: string, id: string, data: Record<string, unknown>) => Promise<void>;

/** The table that holds this patient's row on this phone. */
export async function dashboardRowTable(query: Query, patientId: string): Promise<DashboardRowTable> {
  const held = await query(`SELECT id FROM ${PATIENTS} WHERE id = ? LIMIT 1`, [patientId]);
  return held.length > 0 ? PATIENTS : PATIENT_LIST;
}

/** Write a dashboard edit to the row this phone holds. Returns the table it went to. */
export async function updateDashboardRow(
  deps: { query: Query; update: Update },
  patientId: string,
  fields: Record<string, unknown>,
): Promise<DashboardRowTable> {
  const table = await dashboardRowTable(deps.query, patientId);
  await deps.update(table, patientId, fields);
  return table;
}
