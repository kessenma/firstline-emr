// The phone's patient lists (dashboard and message search) read the shared list columns only.
import { renderHook } from '@testing-library/react-native';

const mockQuery = jest.fn();
jest.mock('../powersync', () => ({
  usePowerSyncQuery: (...args: unknown[]) => mockQuery(...args),
}));
jest.mock('@/db', () => ({
  TABLES: { PATIENTS: 'patients', TELEGRAM_THREADS: 'telegram_threads', TELEGRAM_MESSAGES: 'telegram_messages' },
}));

import { usePatientsWithMessages, mapRowToListItem } from '../usePatients';
import { useMessagePatientSearch } from '../useMessagePatientSearch';
import { PATIENT_LIST_COLUMNS } from '@firstline/shared/patient-dashboard';

const CHART_ONLY = ['email', 'phone', 'dob', 'diagnosis', 'gender', 'occupation', 'icd10', 'bmi'];

function selectList(sql: string): string {
  const m = sql.match(/SELECT([\s\S]*?)FROM/);
  return m ? m[1] : '';
}

describe('phone patient lists', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockQuery.mockReturnValue({ data: [], isLoading: false, error: null, refetch: jest.fn() });
  });

  it('the dashboard selects the list columns and no chart column', () => {
    renderHook(() => usePatientsWithMessages({ filters: { search: 'Bar' } }));
    const [sql, params] = mockQuery.mock.calls[0];
    const select = selectList(sql);
    for (const column of Object.values(PATIENT_LIST_COLUMNS)) {
      expect(select).toContain(`p.${column}`);
    }
    for (const column of CHART_ONLY) {
      expect(`${column}: ${new RegExp(`p\\.${column}\\b`).test(select)}`).toBe(`${column}: false`);
    }
    expect(select).not.toMatch(/p\.\*/);
    // Search goes by name only.
    expect(sql).not.toMatch(/email LIKE|telegram_chat_id LIKE/);
    expect(params).toEqual(['%Bar%', '%Bar%']);
    // Every patient: a held chart's row, else the list row (charts this phone doesn't hold).
    expect(sql).toContain('FROM patients UNION ALL SELECT');
    expect(sql).toContain('FROM patient_list WHERE id NOT IN (SELECT id FROM patients)');
  });

  it('message search selects the list columns and no chart column', () => {
    renderHook(() => useMessagePatientSearch('', { status: 'Pre-Op / Cleared' }));
    const [sql] = mockQuery.mock.calls[0];
    const select = selectList(sql);
    for (const column of CHART_ONLY) {
      expect(`${column}: ${new RegExp(`p\\.${column}\\b`).test(select)}`).toBe(`${column}: false`);
    }
    expect(select).toContain('has_telegram');
    expect(sql).toContain('FROM patient_list WHERE id NOT IN (SELECT id FROM patients)');
  });

  it('a list row keeps list fields only and knows whether there is a chat', () => {
    const item = mapRowToListItem({
      id: 'p1',
      first_name: 'Layla',
      last_name: 'Barakat',
      email: 'l@example.org',
      phone: '{"countryCode":"+961","phoneNumber":"1"}',
      dob: '1990-01-01',
      has_telegram: 0,
      has_thread: 1,
      chief_complaint: 'knee',
      care_team: '[]',
    });
    expect(item).toMatchObject({ id: 'p1', firstName: 'Layla', chiefComplaint: 'knee', hasTelegram: true });
    for (const key of ['email', 'phone', 'dob', 'telegramChatId', 'diagnosis']) {
      expect(key in item).toBe(false);
    }
    expect(mapRowToListItem({ id: 'p2', has_telegram: 0 }).hasTelegram).toBe(false);
  });
});
