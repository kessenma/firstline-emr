// The visit for a note voice dictation saves without the note form (PH-DICTATION-VISIT): the
// form's default (today's open visit, else none), read from this phone's visit rows.
// Dates are built with local-time constructors so the tests pass in any time zone.
import { dictationVisitId } from '../dictationVisit';
import { defaultVisitId } from '../visitPicker';
import { encountersFromSyncRows } from '../visitsLogic';

const NOW = new Date(2026, 11, 14, 11, 30);
const at = (h: number, day = 14) => new Date(2026, 11, day, h, 0).toISOString();

/** A local patient_encounters row as PowerSync hands it to the phone. */
function row(over: Record<string, unknown>): Record<string, unknown> {
  return {
    id: 'v1',
    patient_id: 'p1',
    class: 'AMB',
    status: 'in_progress',
    start_at: at(9),
    source: 'clinician',
    recorded_by_id: 'u1',
    created_at: at(9),
    updated_at: at(9),
    ...over,
  };
}

const read = (rows: Record<string, unknown>[] | undefined) => () => Promise.resolve(rows);

describe('dictationVisitId', () => {
  it("picks today's open visit", async () => {
    await expect(dictationVisitId(read([row({ id: 'today' })]), NOW)).resolves.toBe('today');
  });

  it('gives no visit when the patient has none on this phone', async () => {
    await expect(dictationVisitId(read([]), NOW)).resolves.toBeNull();
    await expect(dictationVisitId(read(undefined), NOW)).resolves.toBeNull();
  });

  it("ignores other days' visits and today's finished, cancelled or removed ones", async () => {
    const rows = [
      row({ id: 'yesterday', start_at: at(9, 13) }),
      row({ id: 'done', status: 'finished' }),
      row({ id: 'cancelled', status: 'cancelled' }),
      row({ id: 'removed', status: 'entered_in_error' }),
    ];
    await expect(dictationVisitId(read(rows), NOW)).resolves.toBeNull();
  });

  it('uses a visit made offline on this phone (not uploaded yet)', async () => {
    const offline = row({ id: 'offline', recorded_by_id: null });
    await expect(dictationVisitId(read([offline]), NOW)).resolves.toBe('offline');
  });

  it('reads synced timestamps with a space instead of T', async () => {
    const synced = row({ id: 'synced', start_at: at(9).replace('T', ' ') });
    await expect(dictationVisitId(read([synced]), NOW)).resolves.toBe('synced');
  });

  it("follows the form's default when there are several", async () => {
    const rows = [row({ id: 'early', start_at: at(8) }), row({ id: 'later', start_at: at(10) }), row({ id: 'planned', status: 'planned', start_at: at(15) })];
    const expected = defaultVisitId(encountersFromSyncRows(rows), NOW);
    expect(expected).toBe('later');
    await expect(dictationVisitId(read(rows), NOW)).resolves.toBe(expected);
  });

  it('saves the note without a visit when the visits cannot be read', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(dictationVisitId(() => Promise.reject(new Error('no db')), NOW)).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
