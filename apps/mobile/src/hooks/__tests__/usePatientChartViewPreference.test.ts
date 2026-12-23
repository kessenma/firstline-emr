// The chart view (tabs or dashboard) is remembered per person on the phone: on a shared phone
// the next person opens charts their own way, before and after their synced setting arrives.

import { act, renderHook } from '@testing-library/react-native';

jest.mock('../../utils/mmkv', () => {
  const data = new Map<string, unknown>();
  return {
    __data: data,
    storage: {
      getString: (k: string) => (typeof data.get(k) === 'string' ? data.get(k) : undefined),
      getBoolean: (k: string) => (typeof data.get(k) === 'boolean' ? data.get(k) : undefined),
      set: (k: string, v: unknown) => data.set(k, v),
      remove: (k: string) => data.delete(k),
    },
  };
});

jest.mock('../../services/TokenStorage', () => {
  const state = { user: null as { id: string } | null };
  return { __state: state, TokenStorage: { getUser: () => state.user } };
});

jest.mock('../powersync', () => {
  const state = { rows: [] as unknown[] };
  return { __state: state, usePowerSyncQuery: () => ({ data: state.rows, isLoading: false }) };
});

jest.mock('../patchUserSettings', () => ({
  patchUserSettings: jest.fn(async () => ({ saved: true })),
  alertIfSettingNotSaved: jest.fn(),
}));

jest.mock('../../db/powerSyncSchema', () => ({ TABLES: { USER_SETTINGS: 'user_settings' } }));

import { usePatientChartViewPreference } from '../usePatientChartViewPreference';

const data = jest.requireMock('../../utils/mmkv').__data as Map<string, unknown>;
const token = jest.requireMock('../../services/TokenStorage').__state as { user: { id: string } | null };
const sync = jest.requireMock('../powersync').__state as { rows: unknown[] };

beforeEach(() => {
  data.clear();
  sync.rows = [];
  token.user = null;
});

describe('chart view per person', () => {
  it('a second person on the phone does not open charts the first person\'s way', async () => {
    token.user = { id: 'amira' };
    const first = renderHook(() => usePatientChartViewPreference());
    await act(async () => {
      await first.result.current.setChartView('dashboard');
    });
    expect(first.result.current.chartView).toBe('dashboard');
    first.unmount();

    token.user = { id: 'bassem' };
    const second = renderHook(() => usePatientChartViewPreference());
    expect(second.result.current.chartView).toBe('tabs');
    second.unmount();

    token.user = { id: 'amira' };
    expect(renderHook(() => usePatientChartViewPreference()).result.current.chartView).toBe('dashboard');
  });

  it('the old per-phone choice goes to the person signed in at the update', () => {
    data.set('patient_chart_view_preference', 'dashboard');
    token.user = { id: 'amira' };
    expect(renderHook(() => usePatientChartViewPreference()).result.current.chartView).toBe('dashboard');
    expect(data.get('patient_chart_view_preference:amira')).toBe('dashboard');
    expect(data.has('patient_chart_view_preference')).toBe(false);
  });

  it('a pending choice of one person does not hold back another person\'s synced setting', () => {
    data.set('patient_chart_view_dirty:amira', true);
    data.set('patient_chart_view_preference:amira', 'tabs');
    token.user = { id: 'bassem' };
    sync.rows = [{ id: 's1', patient_chart_view: 'dashboard' }];
    const { result } = renderHook(() => usePatientChartViewPreference());
    expect(result.current.chartView).toBe('dashboard');
    expect(data.get('patient_chart_view_preference:bassem')).toBe('dashboard');
  });
});
