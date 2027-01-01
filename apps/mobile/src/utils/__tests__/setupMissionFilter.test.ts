// A telehealth demo visitor's mission lists leave out the seeded surgical missions on the phone
// too (@firstline/shared/demo setupMissions.ts; utils/setupListFilter.ts): every list that reads
// hooks/useMissions (Profile's My Missions, its Edit sheet, the filters, the admin's list) drops
// the ids the visitor's own profile names. A surgical visitor and every non-demo server get every
// synced mission, as before.
import { renderHook } from '@testing-library/react-native';
import type { DemoInfo } from '@firstline/shared/demo';

const mockQuery = jest.fn();
jest.mock('../../hooks/powersync', () => ({
  usePowerSyncQuery: (...args: unknown[]) => mockQuery(...args),
}));
jest.mock('@/db', () => ({ TABLES: { MISSIONS: 'missions' } }));
// The profile store the list hooks read (required lazily by hooks/useLeftOutPatients.ts).
jest.mock('../../services/OrgProfileService', () => {
  const state: { snapshot: unknown } = { snapshot: { profile: null } };
  return {
    __state: state,
    orgProfileStore: { subscribe: () => () => {}, getSnapshot: () => state.snapshot },
  };
});

import { useMissions, useMyMissions } from '../../hooks/useMissions';
import { leftOutMissionsKey, missionsListed } from '../setupListFilter';
import { parseDemoInfo } from '../orgProfile';

const AMMAN = '5a1e6a52-6f1a-5c0e-8a3b-111111111111';
const IRBID = '5a1e6a52-6f1a-5c0e-8a3b-222222222222';
const MADE = '7d0c2f4e-1a2b-4c3d-9e8f-333333333333';
const IDS = [AMMAN, IRBID];

const row = (id: string, name: string) => ({
  id,
  name,
  status: 'active',
  country: 'Jordan',
  city: null,
  hospitals: null,
  description: null,
  start_date: null,
  end_date: null,
  urls: null,
  is_active_intake: 0,
  default_intake_hospital: null,
});
const ROWS = [row(AMMAN, 'Amman Orthopedic Mission'), row(MADE, 'Made-up Telehealth Program'), row(IRBID, 'Irbid Follow-up Clinic')];

const setDemo = (demo: Partial<DemoInfo> | null) => {
  (jest.requireMock('../../services/OrgProfileService') as { __state: { snapshot: unknown } }).__state.snapshot = {
    profile: { name: 'Clinic', ...(demo === null ? {} : { demo: { roles: [], notice: 'x', ...demo } }) },
  };
};

const names = (list: Array<{ name: string }>) => list.map((m) => m.name);

describe('the seeded missions on the phone', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockQuery.mockReturnValue({ data: ROWS, isLoading: false, error: null });
  });

  it('the rule: the ids from a telehealth profile, nothing otherwise', () => {
    expect(leftOutMissionsKey({ setup: 'telehealth', leftOutMissions: IDS })).toBe(JSON.stringify(IDS));
    for (const demo of [{ setup: 'surgical' as const, leftOutMissions: IDS }, { setup: null, leftOutMissions: IDS }, { setup: 'telehealth' as const }, null]) {
      expect(leftOutMissionsKey(demo)).toBe('');
    }
    const rows = [{ id: AMMAN }, { id: MADE }];
    expect(missionsListed(rows, '')).toBe(rows);
    expect(missionsListed(rows, JSON.stringify(IDS))).toEqual([{ id: MADE }]);
  });

  it('the profile keeps the ids a server sends, and only ids', () => {
    expect(parseDemoInfo({ roles: ['admin'], setup: 'telehealth', leftOutMissions: [AMMAN, 'x', 7, null, IRBID] })).toMatchObject({
      leftOutMissions: IDS,
    });
    expect(parseDemoInfo({ roles: ['admin'], setup: 'telehealth' })).not.toHaveProperty('leftOutMissions');
    expect(parseDemoInfo({ roles: ['admin'], leftOutMissions: 'x' })).not.toHaveProperty('leftOutMissions');
  });

  it("telehealth: every mission list leaves them out, the visitor's own membership too", () => {
    setDemo({ setup: 'telehealth', leftOutMissions: IDS });
    expect(names(renderHook(() => useMissions()).result.current.missions)).toEqual(['Made-up Telehealth Program']);
    expect(renderHook(() => useMyMissions([AMMAN, MADE])).result.current.missions.map((m) => m.id)).toEqual([MADE]);
  });

  it('surgical visitors and non-demo servers: every synced mission, in the same order', () => {
    for (const demo of [null, { setup: 'surgical' as const, leftOutMissions: IDS }, { setup: null }]) {
      setDemo(demo);
      expect(names(renderHook(() => useMissions()).result.current.missions)).toEqual(ROWS.map((r) => r.name));
      expect(renderHook(() => useMyMissions([AMMAN])).result.current.missions.map((m) => m.id)).toEqual([AMMAN]);
    }
  });
});
