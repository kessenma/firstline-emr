// ST-16: rows belong to the query that produced them.
import { act, renderHook } from '@testing-library/react-native';

type Watcher = { sql: string; params: unknown[]; onResult: (rows: unknown[]) => void };
const mockWatchers: Watcher[] = [];
let mockInitialized = true;

jest.mock('../usePowerSync', () => ({
  usePowerSync: () => ({
    isInitialized: mockInitialized,
    service: {
      watch: (sql: string, params: unknown[], handlers: { onResult: (rows: unknown[]) => void }) => {
        mockWatchers.push({ sql, params, onResult: handlers.onResult });
      },
    },
  }),
}));

import { usePowerSyncQuery } from '../usePowerSyncQuery';

const SQL = 'SELECT * FROM notes WHERE patient_id = ?';
const latest = () => mockWatchers[mockWatchers.length - 1];

beforeEach(() => {
  mockWatchers.length = 0;
  mockInitialized = true;
});

describe('usePowerSyncQuery (ST-16)', () => {
  it("drops patient A's rows as soon as the query is for patient B", () => {
    const hook = renderHook(({ id }: { id: string }) => usePowerSyncQuery(SQL, [id]), { initialProps: { id: 'A' } });
    act(() => latest().onResult([{ id: 'note-of-A' }]));
    expect(hook.result.current.data).toEqual([{ id: 'note-of-A' }]);

    hook.rerender({ id: 'B' });
    expect(latest().params).toEqual(['B']);
    expect(hook.result.current.data).toBeUndefined();

    act(() => latest().onResult([{ id: 'note-of-B' }]));
    expect(hook.result.current.data).toEqual([{ id: 'note-of-B' }]);
  });

  it('drops rows when the query is switched off', () => {
    const hook = renderHook(({ enabled }: { enabled: boolean }) => usePowerSyncQuery(SQL, ['A'], { enabled }), {
      initialProps: { enabled: true },
    });
    act(() => latest().onResult([{ id: 'note-of-A' }]));
    hook.rerender({ enabled: false });
    expect(hook.result.current.data).toBeUndefined();
  });

  it('drops rows when the database closes (sign-out)', () => {
    const hook = renderHook(() => usePowerSyncQuery(SQL, ['A']));
    act(() => latest().onResult([{ id: 'note-of-A' }]));
    mockInitialized = false;
    hook.rerender({});
    expect(hook.result.current.data).toBeUndefined();
  });

  it('keeps rows across a refetch and a re-render with equal params', () => {
    const hook = renderHook(({ id }: { id: string }) => usePowerSyncQuery(SQL, [id]), { initialProps: { id: 'A' } });
    act(() => latest().onResult([{ id: 'note-of-A' }]));
    hook.rerender({ id: 'A' });
    expect(hook.result.current.data).toEqual([{ id: 'note-of-A' }]);
    act(() => {
      void hook.result.current.refetch();
    });
    expect(hook.result.current.data).toEqual([{ id: 'note-of-A' }]);
  });
});
