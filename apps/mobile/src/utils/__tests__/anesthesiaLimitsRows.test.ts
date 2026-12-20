// How a local anesthetic dose is kept in the phone's synced tables (utils/anesthesia/rows.ts).
// The check itself and its pinned numbers are tested in packages/shared/src/anesthesia.
import { doseLine } from '@firstline/shared/anesthesia';
import { doseStatement, dosesFromRows } from '../anesthesia/rows';

describe('on the record', () => {
  test('a dose keeps its epinephrine answer and its volume entry', () => {
    const statement = doseStatement(
      {
        id: 'dose-1',
        caseId: 'case-1',
        patientId: 'patient-1',
        happenedAt: '2026-03-03T14:05:00.000Z',
        author: { id: 'user-1', name: 'Dr Test', deviceId: 'device-1' },
        nowIso: '2026-03-03T14:05:10.000Z',
      },
      {
        drug: 'Lidocaine',
        drugKey: 'lidocaine',
        strength: '1%',
        dose: 200,
        unit: 'mg',
        route: 'Local',
        withEpinephrine: true,
        volumeMl: 20,
        mgPerMl: 10,
      },
    );
    const columns = statement.sql.slice(statement.sql.indexOf('(') + 1, statement.sql.indexOf(')')).split(',').map((c) => c.trim());
    const row: Record<string, unknown> = {};
    columns.forEach((c, i) => (row[c] = statement.params[i]));
    expect(row).toMatchObject({ with_epinephrine: 1, volume_ml: 20, mg_per_ml: 10, dose: 200, unit: 'mg', strength: '1%' });
    const [read] = dosesFromRows([row]);
    expect(read).toMatchObject({ withEpinephrine: true, volumeMl: 20, mgPerMl: 10 });
    expect(doseLine(read)).toBe('Lidocaine 200 mg Local · 20 mL × 1% (10 mg/mL) · with epinephrine');
  });

  test('a dose charted before the check existed reads as plain, typed in mg', () => {
    const [read] = dosesFromRows([
      { id: 'd', case_id: 'c', happened_at: '2026-03-03T14:05:00.000Z', entered_at: '2026-03-03T14:05:00.000Z', drug: 'Lidocaine', dose: 50, unit: 'mg' },
    ]);
    expect(read).toMatchObject({ withEpinephrine: false, volumeMl: null, mgPerMl: null });
  });
});
