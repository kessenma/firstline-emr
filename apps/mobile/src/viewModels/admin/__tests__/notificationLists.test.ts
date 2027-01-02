// The server lists of Admin › Notifications (admin-parity M2): central notifications and
// notifications by person read page by page with the web's filters, and a read that fails or
// gets no answer says so instead of showing an empty list (D6).
import { act, renderHook, waitFor } from '@testing-library/react-native';

jest.mock('../../../utils/admin/notificationsAdminApi', () => ({
  getCentralNotifications: jest.fn(),
  getUserNotificationsPage: jest.fn(),
}));

import { useCentralNotificationsViewModel } from '../useCentralNotificationsViewModel';
import { useAdminUserNotificationsViewModel } from '../useAdminUserNotificationsViewModel';
import { usePagedAdminList } from '../usePagedAdminList';
import { NO_CONNECTION_MESSAGE } from '../../../utils/apiFailure';

const api = jest.requireMock('../../../utils/admin/notificationsAdminApi') as {
  getCentralNotifications: jest.Mock;
  getUserNotificationsPage: jest.Mock;
};

const row = (id: string) => ({ id, message: `m ${id}`, type: 'message', createdAt: '2026-12-01T10:00:00.000Z', recipientCount: 2, readCount: 1 });
const page = (ids: string[], totalPages: number, totalCount = 30) => ({
  ok: true,
  data: { notifications: ids.map(row), totalPages, totalCount },
});

beforeEach(() => {
  api.getCentralNotifications.mockReset();
  api.getUserNotificationsPage.mockReset();
});

describe('central notifications', () => {
  it('reads page 1 on open, then the next page on "Load more"', async () => {
    api.getCentralNotifications.mockImplementation(async (_f, p: number) => (p === 1 ? page(['a', 'b'], 2) : page(['c'], 2)));
    const { result } = renderHook(() => useCentralNotificationsViewModel());
    await waitFor(() => expect(result.current.items.map(i => i.id)).toEqual(['a', 'b']));
    expect(result.current.hasMore).toBe(true);
    expect(result.current.totalCount).toBe(30);
    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.items.map(i => i.id)).toEqual(['a', 'b', 'c']);
    expect(result.current.hasMore).toBe(false);
    expect(api.getCentralNotifications.mock.calls.map(c => c[1])).toEqual([1, 2]);
  });

  it('starts again from page 1 with the filters when one changes, the person by id', async () => {
    api.getCentralNotifications.mockImplementation(async () => page(['a'], 1));
    const { result } = renderHook(() => useCentralNotificationsViewModel());
    await waitFor(() => expect(api.getCentralNotifications).toHaveBeenCalledTimes(1));
    act(() => result.current.setFilter('type', 'alert'));
    await waitFor(() => expect(api.getCentralNotifications).toHaveBeenCalledTimes(2));
    act(() => result.current.choosePerson({ id: 'u-9', name: 'Sara Odeh', email: 's@example.org' }));
    await waitFor(() => expect(api.getCentralNotifications).toHaveBeenCalledTimes(3));
    expect(api.getCentralNotifications.mock.calls[2]).toEqual([
      { patientId: null, userId: 'u-9', type: 'alert', notificationType: null, specialty: null },
      1,
    ]);
    expect(result.current.person?.name).toBe('Sara Odeh');
    act(() => result.current.resetFilters());
    await waitFor(() => expect(api.getCentralNotifications).toHaveBeenCalledTimes(4));
    expect(result.current.person).toBeNull();
    expect(result.current.filters.userId).toBeNull();
  });

  it('says "no connection" when the read got no answer', async () => {
    api.getCentralNotifications.mockResolvedValue({ ok: false, error: NO_CONNECTION_MESSAGE, offline: true, status: 0 });
    const { result } = renderHook(() => useCentralNotificationsViewModel());
    await waitFor(() => expect(result.current.error).toBe(NO_CONNECTION_MESSAGE));
    expect(result.current.offline).toBe(true);
    expect(result.current.items).toEqual([]);
  });

  it('reads nothing while its tab is closed', async () => {
    api.getCentralNotifications.mockResolvedValue(page([], 0));
    renderHook(() => useCentralNotificationsViewModel(false));
    await act(async () => undefined);
    expect(api.getCentralNotifications).not.toHaveBeenCalled();
  });
});

describe('notifications by person', () => {
  it('sends the chosen person id and type', async () => {
    api.getUserNotificationsPage.mockResolvedValue(page(['x'], 1));
    const { result } = renderHook(() => useAdminUserNotificationsViewModel());
    await waitFor(() => expect(api.getUserNotificationsPage).toHaveBeenCalledWith({ userId: null, type: null }, 1));
    act(() => result.current.choosePerson({ id: 'u-1', name: 'Omar Haddad', email: 'o@example.org' }));
    act(() => result.current.setType('alert'));
    await waitFor(() => expect(api.getUserNotificationsPage).toHaveBeenLastCalledWith({ userId: 'u-1', type: 'alert' }, 1));
  });

  it("keeps the rows already shown when a later page is refused, and says why", async () => {
    api.getUserNotificationsPage.mockImplementation(async (_f, p: number) =>
      p === 1 ? page(['a'], 3) : { ok: false, error: 'Internal Server Error', offline: false, status: 500 },
    );
    const { result } = renderHook(() => useAdminUserNotificationsViewModel());
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.items.map(i => i.id)).toEqual(['a']);
    expect(result.current.error).toBe('Internal Server Error');
    expect(result.current.offline).toBe(false);
  });
});

describe('usePagedAdminList', () => {
  it('drops an answer that arrives after a newer read started', async () => {
    let resolveFirst: (v: unknown) => void = () => undefined;
    const first = new Promise(r => {
      resolveFirst = r;
    });
    type Fetch = (p: number) => Promise<any>;
    const fetchA: Fetch = jest.fn(() => first as Promise<any>);
    const fetchB: Fetch = jest.fn(async () => page(['new'], 1) as any);
    const { result, rerender } = renderHook(({ f }: { f: Fetch }) => usePagedAdminList<any>(f), {
      initialProps: { f: fetchA },
    });
    rerender({ f: fetchB });
    await waitFor(() => expect(result.current.items.map((i: any) => i.id)).toEqual(['new']));
    await act(async () => {
      resolveFirst(page(['old'], 1));
    });
    expect(result.current.items.map((i: any) => i.id)).toEqual(['new']);
  });
});
