// Saving the assessment before anesthesia on the phone (services/anesthesiaCases.ts,
// saveAssessment): it writes to the phone's own database only, so it works without a
// connection; a first one is one row, a correction is the new row and the strike of the one it
// replaces in one transaction; what the shared reader refuses writes nothing.
// Made-up people only; every value is a test value.
import { ASSESSMENT_EMPTY_ERROR, emptyAssessmentDraft } from '@firstline/shared/anesthesia';

const mockExecuted: { sql: string; params: unknown[] }[][] = [];
jest.mock('../powersync/PowerSyncService', () => ({
  PowerSyncService: {
    getInstance: () => ({
      getDatabase: () => ({
        writeTransaction: async (work: (tx: { execute: (sql: string, params: unknown[]) => Promise<void> }) => Promise<void>) => {
          const statements: { sql: string; params: unknown[] }[] = [];
          await work({ execute: async (sql, params) => void statements.push({ sql, params }) });
          mockExecuted.push(statements);
        },
      }),
    }),
  },
}));
jest.mock('../TokenStorage', () => ({
  TokenStorage: { getUser: () => ({ id: '44444444-4444-4444-8444-444444444444', firstName: 'Made-up', lastName: 'Tester' }) },
}));
jest.mock('../deviceId', () => ({ getDeviceId: async () => 'test-phone-1' }));

import { saveAssessment } from '../anesthesiaCases';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const FIRST = '22222222-2222-4222-8222-222222222222';
const fetchSpy = jest.fn();

beforeEach(() => {
  mockExecuted.length = 0;
  fetchSpy.mockReset();
  (globalThis as { fetch?: unknown }).fetch = fetchSpy;
});

describe('saving an assessment with no connection', () => {
  it('a first one is one local row, written without asking the server anything', async () => {
    const saved = await saveAssessment(PATIENT, { ...emptyAssessmentDraft(), asaClass: 2, technique: 'General', note: 'test note' });
    if (!saved.ok) throw new Error('expected ok');
    expect(mockExecuted).toHaveLength(1);
    expect(mockExecuted[0]).toHaveLength(1);
    const [{ sql, params }] = mockExecuted[0];
    expect(sql.startsWith('INSERT INTO anesthesia_assessments (')).toBe(true);
    expect(params[0]).toBe(saved.id);
    expect(params).toEqual(expect.arrayContaining([PATIENT, 'Made-up Tester', 'test-phone-1', 'final', 2, 'General', 'test note']));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('a correction is the new row and the strike of the original, in one transaction', async () => {
    const saved = await saveAssessment(PATIENT, { ...emptyAssessmentDraft(), asaClass: 3 }, { id: FIRST, caseId: null });
    if (!saved.ok) throw new Error('expected ok');
    expect(mockExecuted).toHaveLength(1);
    const [insert, strike] = mockExecuted[0];
    expect(mockExecuted[0]).toHaveLength(2);
    expect(insert.sql.startsWith('INSERT INTO anesthesia_assessments (')).toBe(true);
    expect(insert.params).toContain(FIRST);
    expect(strike.sql.startsWith('UPDATE anesthesia_assessments SET status = ?, struck_at = ?, struck_by_name = ?')).toBe(true);
    expect(strike.params).toEqual(['entered_in_error', expect.any(String), 'Made-up Tester', FIRST]);
    expect(mockExecuted[0].some((s) => /DELETE/i.test(s.sql))).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('what the shared reader refuses is answered, and nothing is written', async () => {
    expect(await saveAssessment(PATIENT, emptyAssessmentDraft())).toEqual({ ok: false, errors: [ASSESSMENT_EMPTY_ERROR] });
    expect(mockExecuted).toEqual([]);
  });
});
