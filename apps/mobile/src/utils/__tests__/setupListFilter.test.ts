// A telehealth demo visitor's patient lists leave out the surgical seed copies on the phone too
// (@firstline/shared/demo setupPatients.ts; utils/setupListFilter.ts): the dashboard, its cards
// and the patient search add one condition, from the ids the visitor's own profile names. A
// surgical visitor and every non-demo server keep their SQL as it was; a chart opened by id
// (usePatient) is never filtered.
import { renderHook } from '@testing-library/react-native';
import type { DemoInfo } from '@firstline/shared/demo';

const mockQuery = jest.fn();
jest.mock('../../hooks/powersync', () => ({
  usePowerSyncQuery: (...args: unknown[]) => mockQuery(...args),
}));
jest.mock('@/db', () => ({
  TABLES: { PATIENTS: 'patients', TELEGRAM_THREADS: 'telegram_threads', TELEGRAM_MESSAGES: 'telegram_messages' },
}));
// The profile store the list hooks read (required lazily by hooks/useLeftOutPatients.ts).
jest.mock('../../services/OrgProfileService', () => {
  const state: { snapshot: unknown } = { snapshot: { profile: null } };
  return {
    __state: state,
    orgProfileStore: { subscribe: () => () => {}, getSnapshot: () => state.snapshot },
  };
});

import { usePatient, usePatients, usePatientsWithMessages } from '../../hooks/usePatients';
import { useMessagePatientSearch } from '../../hooks/useMessagePatientSearch';
import { leftOutPatientsFilter, leftOutPatientsKey } from '../setupListFilter';
import { parseDemoInfo } from '../orgProfile';

const COPY_1 = '0b1e6a52-6f1a-5c0e-8a3b-111111111111';
const COPY_2 = '0b1e6a52-6f1a-5c0e-8a3b-222222222222';
const IDS = [COPY_1, COPY_2];
const KEY = JSON.stringify(IDS);
const CONDITION = 'NOT IN (SELECT value FROM json_each(?))';

/** The cached profile: a demo block with `demo`, or a non-demo server's profile for null. */
const setDemo = (demo: Partial<DemoInfo> | null) => {
  (jest.requireMock('../../services/OrgProfileService') as { __state: { snapshot: unknown } }).__state.snapshot = {
    profile: { name: 'Clinic', ...(demo === null ? {} : { demo: { roles: [], notice: 'x', ...demo } }) },
  };
};

/** Every SQL text and its parameters the hook asked for. */
const calls = () => mockQuery.mock.calls.map(([sql, params]) => ({ sql: sql as string, params: params as unknown[] }));

describe('the rule on the phone', () => {
  it('telehealth: the ids from the profile, as one JSON text and one condition', () => {
    expect(leftOutPatientsKey({ setup: 'telehealth', leftOutPatients: IDS })).toBe(KEY);
    expect(leftOutPatientsFilter(KEY, 'p')).toEqual({ condition: `p.id ${CONDITION}`, param: KEY });
    expect(leftOutPatientsFilter(KEY)).toEqual({ condition: `id ${CONDITION}`, param: KEY });
  });

  it('surgical, no answer, no list, no demo: nothing is left out', () => {
    for (const demo of [{ setup: 'surgical' as const, leftOutPatients: IDS }, { setup: null, leftOutPatients: IDS }, { setup: 'telehealth' as const }, null]) {
      expect(leftOutPatientsKey(demo)).toBe('');
    }
    expect(leftOutPatientsFilter('')).toBeNull();
  });

  it('the profile keeps the ids a server sends, and only ids', () => {
    expect(parseDemoInfo({ roles: ['admin'], setup: 'telehealth', leftOutPatients: [COPY_1, 'x', 7, null, COPY_2] })).toMatchObject({
      leftOutPatients: IDS,
    });
    expect(parseDemoInfo({ roles: ['admin'], setup: 'telehealth' })).not.toHaveProperty('leftOutPatients');
    expect(parseDemoInfo({ roles: ['admin'], leftOutPatients: 'x' })).not.toHaveProperty('leftOutPatients');
  });
});

describe('the lists', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockQuery.mockReturnValue({ data: [], isLoading: false, error: null, refetch: jest.fn() });
  });

  it('telehealth: the dashboard leaves the seed copies out in its query, after the other filters', () => {
    setDemo({ setup: 'telehealth', leftOutPatients: IDS });
    renderHook(() => usePatientsWithMessages({ filters: { search: 'Bar' } }));
    const [{ sql, params }] = calls();
    expect(sql).toContain(`p.id ${CONDITION}`);
    expect(params).toEqual(['%Bar%', '%Bar%', KEY]);
  });

  it('telehealth: the patient search and its count leave them out', () => {
    setDemo({ setup: 'telehealth', leftOutPatients: IDS });
    renderHook(() => useMessagePatientSearch('', { status: 'New' }));
    const asked = calls();
    expect(asked.length).toBeGreaterThan(0);
    for (const { sql, params } of asked) {
      expect(sql).toContain(`p.id ${CONDITION}`);
      expect(params).toEqual(['New', KEY]);
    }
  });

  it('telehealth: the older list hook and its count leave them out too', () => {
    setDemo({ setup: 'telehealth', leftOutPatients: IDS });
    renderHook(() => usePatients({ filters: { status: 'New' } }));
    const asked = calls();
    expect(asked).toHaveLength(2);
    for (const { sql, params } of asked) {
      expect(sql).toContain(`id ${CONDITION}`);
      expect(params).toEqual([KEY, 'New']);
    }
  });

  it('a chart opened by id is never filtered', () => {
    setDemo({ setup: 'telehealth', leftOutPatients: IDS });
    renderHook(() => usePatient(COPY_1));
    const [{ sql, params }] = calls();
    expect(sql).not.toContain('json_each');
    expect(params).toEqual([COPY_1]);
  });

  it('surgical visitors and non-demo servers: the same SQL as before, no extra parameter', () => {
    const plain = () => {
      mockQuery.mockClear();
      renderHook(() => usePatientsWithMessages({ filters: { search: 'Bar' } }));
      renderHook(() => useMessagePatientSearch('', { status: 'New' }));
      return calls();
    };
    setDemo(null);
    const noDemo = plain();
    for (const { sql } of noDemo) expect(sql).not.toContain('json_each');
    expect(noDemo[0].params).toEqual(['%Bar%', '%Bar%']);
    setDemo({ setup: 'surgical', leftOutPatients: IDS });
    expect(plain()).toEqual(noDemo);
  });
});
