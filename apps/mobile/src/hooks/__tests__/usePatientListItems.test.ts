// usePatientListItems: local rows → items, the four states, and the query it watches.
import { renderHook } from '@testing-library/react-native';

const mockQuery = jest.fn();
jest.mock('../powersync', () => ({
  usePowerSyncQuery: (...args: unknown[]) => mockQuery(...args),
}));

import { usePatientListItems, PATIENT_LIST_ITEMS_SQL } from '../usePatientListItems';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const refetch = jest.fn();

function result(over: { data?: unknown[]; error?: Error | null }) {
  return { data: undefined, error: null, refetch, ...over };
}

describe('usePatientListItems', () => {
  beforeEach(() => mockQuery.mockReset());

  it('watches this patient\'s rows, removed ones left out, in creation order', () => {
    mockQuery.mockReturnValue(result({ data: [] }));
    renderHook(() => usePatientListItems(PATIENT));
    const [sql, params, options] = mockQuery.mock.calls[0];
    expect(sql).toBe(PATIENT_LIST_ITEMS_SQL);
    expect(sql).toMatch(/FROM patient_list_items/);
    expect(sql).toMatch(/status != 'entered_in_error'/);
    expect(sql).toMatch(/ORDER BY created_at ASC/);
    expect(params).toEqual([PATIENT]);
    expect(options).toEqual({ enabled: true });
  });

  it('is loading until the first result', () => {
    mockQuery.mockReturnValue(result({}));
    const { result: r } = renderHook(() => usePatientListItems(PATIENT));
    expect(r.current).toMatchObject({ loading: true, error: null, items: [] });
  });

  it('maps rows with the shared mapper and drops unknown kinds', () => {
    mockQuery.mockReturnValue(
      result({
        data: [
          {
            id: 'a',
            patient_id: PATIENT,
            kind: 'allergy',
            text: 'Penicillin',
            severity: 'severe',
            status: 'active',
            source: 'legacy_app',
            created_at: '2026-12-01 08:00:00+00',
          },
          { id: 'b', patient_id: PATIENT, kind: 'something_new', text: 'x' },
        ],
      }),
    );
    const { result: r } = renderHook(() => usePatientListItems(PATIENT));
    expect(r.current.loading).toBe(false);
    expect(r.current.items).toHaveLength(1);
    expect(r.current.items[0]).toMatchObject({
      id: 'a',
      kind: 'allergy',
      text: 'Penicillin',
      severity: 'severe',
      source: 'legacy_app',
      createdAt: '2026-12-01T08:00:00Z',
    });
  });

  it('reports a read error and is not loading', () => {
    mockQuery.mockReturnValue(result({ error: new Error('no such table: patient_list_items') }));
    const { result: r } = renderHook(() => usePatientListItems(PATIENT));
    expect(r.current).toMatchObject({ loading: false, error: 'no such table: patient_list_items' });
  });

  it('stays idle without a patient id', () => {
    mockQuery.mockReturnValue(result({}));
    const { result: r } = renderHook(() => usePatientListItems(''));
    expect(mockQuery.mock.calls[0][2]).toEqual({ enabled: false });
    expect(r.current.loading).toBe(false);
  });
});
