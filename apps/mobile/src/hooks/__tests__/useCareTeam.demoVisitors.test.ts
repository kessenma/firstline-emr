// A shared patient's care team on a demo leaves other visitors' own accounts out
// (docs/features/demo-per-visitor.md); the viewer, the seeded staff and every account on an
// organization's server stay.
import { renderHook } from '@testing-library/react-native';

const mockRows: Array<Record<string, unknown>> = [];
let mockViewer: { id: string; email: string } = { id: 'me', email: 'doctor-aaaa@visitor.demo.firstline.local' };
jest.mock('../powersync', () => ({
  usePowerSyncQuery: () => ({ data: mockRows, loading: false, error: null }),
}));
jest.mock('../../services/TokenStorage', () => ({
  TokenStorage: { getUser: () => mockViewer },
}));
jest.mock('../../services/powersync/PowerSyncService', () => ({
  PowerSyncService: { getInstance: () => ({ insert: jest.fn(), update: jest.fn() }) },
}));
jest.mock('../../db/powerSyncSchema', () => ({ TABLES: { PATIENT_CARE_TEAM: 'patient_care_team', USERS: 'users' } }));

import { useCareTeam } from '../useCareTeamActions';

const row = (userId: string, email: string, isLead = 0) => ({
  id: `pct-${userId}`,
  patient_id: 'p1',
  user_id: userId,
  role: 'consulting',
  is_lead: isLead,
  user_name: 'Sara Nasser',
  user_email: email,
});

describe('useCareTeam on a demo', () => {
  it("leaves out other visitors' accounts and the viewer's own original; keeps the rest", () => {
    mockViewer = { id: 'me', email: 'doctor-aaaa@visitor.demo.firstline.local' };
    mockRows.length = 0;
    mockRows.push(
      row('omar', 'omar@demo.firstline.local', 1),
      row('sara', 'sara@demo.firstline.local'),
      row('me', 'doctor-aaaa@visitor.demo.firstline.local'),
      row('someone-else', 'doctor-bbbb@visitor.demo.firstline.local'),
      row('no-user-row', null as unknown as string),
    );
    const { result } = renderHook(() => useCareTeam('p1'));
    expect(result.current.careTeam.map((m) => m.userId)).toEqual(['omar', 'me', 'no-user-row']);
    expect(result.current.isCurrentUserOnTeam).toBe(true);
  });

  it('on an organization server nobody is left out', () => {
    mockViewer = { id: 'a', email: 'a@clinic.org' };
    mockRows.length = 0;
    mockRows.push(row('a', 'a@clinic.org', 1), row('b', 'b@clinic.org'));
    const { result } = renderHook(() => useCareTeam('p1'));
    expect(result.current.careTeam).toHaveLength(2);
  });
});
