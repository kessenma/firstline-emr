// useNotificationsViewModel, the send form (admin-parity M2, F9): what the phone sends to
// POST /api/notifications/admin (description, action address, links, pictures, as the web's
// form), and the picture upload to /api/notifications/admin/upload-image.
import { act, renderHook } from '@testing-library/react-native';
import { installRecordingFormData, partsOf } from '../../../testing/recordingFormData';

jest.mock('../../../hooks/powersync', () => {
  const query = { data: [], error: null, loading: false, isRefetching: false, refetch: jest.fn() };
  return { usePowerSync: () => ({ isInitialized: true }), usePowerSyncQuery: () => query };
});
jest.mock('../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: () => 'tok', getUser: () => ({ id: 'admin-1' }) },
}));
jest.mock('../../../config', () => ({ getBaseUrl: () => 'https://clinic.example.test' }));
jest.mock('../../../services/demoUploads', () => ({ assertUploadAllowed: jest.fn() }));

import { useNotificationsViewModel } from '../useNotificationsViewModel';

function answer(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

let fetchMock: jest.Mock;
let restoreFormData: () => void;
beforeEach(() => {
  fetchMock = jest.fn(async () => answer(200, { message: 'Notification sent successfully.' }));
  (globalThis as any).fetch = fetchMock;
  restoreFormData = installRecordingFormData();
});
afterEach(() => restoreFormData());

describe('useNotificationsViewModel send', () => {
  it('sends description, action address, links and pictures as the web form does', async () => {
    const { result } = renderHook(() => useNotificationsViewModel());
    fetchMock.mockImplementationOnce(async () =>
      answer(201, { filePath: 'admin-notifications/a.png', fileName: 'a.png', fileSize: 2048, contentType: 'image/png' }),
    );
    await act(async () => {
      await result.current.uploadImage({ uri: 'file:///tmp/A.png', name: 'a.png', type: 'image/png', size: 2048 });
    });
    act(() => {
      result.current.setMessage(' Clinic closed Friday ');
      result.current.setType('reminder');
      result.current.setNotifyDoctors(true);
      result.current.setDescription('- bring keys\n');
      result.current.setActionUrl(' /profile ');
      result.current.addLink();
      result.current.addLink();
    });
    act(() => {
      result.current.updateLink(0, 'url', 'https://example.org/rota');
      result.current.updateLink(0, 'displayName', 'Rota');
    });
    await act(async () => {
      await result.current.sendNotification();
    });

    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('https://clinic.example.test/api/notifications/admin');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual({
      message: 'Clinic closed Friday',
      type: 'reminder',
      notifyDoctors: true,
      notifyTriage: false,
      senderId: 'admin-1',
      actionUrl: '/profile',
      description: '- bring keys',
      // The second, empty link row is left out.
      links: [{ url: 'https://example.org/rota', displayName: 'Rota' }],
      images: [{ filePath: 'admin-notifications/a.png', fileName: 'a.png', fileSize: 2048, contentType: 'image/png' }],
    });
    // The form is cleared after a send.
    expect(result.current.message).toBe('');
    expect(result.current.images).toEqual([]);
    expect(result.current.links).toEqual([]);
  });

  it("sends null for what wasn't filled in", async () => {
    const { result } = renderHook(() => useNotificationsViewModel());
    act(() => {
      result.current.setMessage('Hello');
      result.current.setNotifyTriage(true);
    });
    await act(async () => {
      await result.current.sendNotification();
    });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ actionUrl: null, description: null, links: null, images: null, notifyTriage: true });
  });

  it('uploads one picked picture as form data', async () => {
    const { result } = renderHook(() => useNotificationsViewModel());
    fetchMock.mockImplementationOnce(async () =>
      answer(201, { filePath: 'p/b.jpg', fileName: 'b.jpg', fileSize: 10, contentType: 'image/jpeg' }),
    );
    await act(async () => {
      await result.current.uploadImage({ uri: 'file:///tmp/B.jpg', name: 'b.jpg', type: 'image/jpeg', size: 10 });
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://clinic.example.test/api/notifications/admin/upload-image');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ Authorization: 'Bearer tok' });
    expect(partsOf(init.body)).toEqual([
      { fieldName: 'file', uri: 'file:///tmp/B.jpg', name: 'b.jpg', type: 'image/jpeg' },
    ]);
    expect(result.current.images).toHaveLength(1);
  });

  it("refuses a picture the route won't take without sending it", async () => {
    const { result } = renderHook(() => useNotificationsViewModel());
    await act(async () => {
      await result.current.uploadImage({ uri: 'file:///tmp/C.heic', name: 'c.heic', type: 'image/heic', size: 10 });
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.sendError?.message).toMatch(/PNG, JPG and WebP/);
    expect(result.current.images).toEqual([]);
  });

  it("shows the upload route's refusal and keeps the form", async () => {
    const { result } = renderHook(() => useNotificationsViewModel());
    fetchMock.mockImplementationOnce(async () => answer(400, { error: 'Invalid file type. Allowed: PNG, JPG, WebP' }));
    await act(async () => {
      await result.current.uploadImage({ uri: 'file:///tmp/D.png', name: 'd.png', type: 'image/png', size: 10 });
    });
    expect(result.current.sendError?.message).toBe('Invalid file type. Allowed: PNG, JPG, WebP');
    expect(result.current.historyError).toBeNull();
  });

  it("keeps the form and says the route's reason when the send is refused", async () => {
    const { result } = renderHook(() => useNotificationsViewModel());
    fetchMock.mockImplementationOnce(async () =>
      answer(400, { error: 'No users found for the selected roles.', reason: 'no_recipients' }),
    );
    act(() => {
      result.current.setMessage('Hello');
      result.current.setNotifyDoctors(true);
    });
    await act(async () => {
      await expect(result.current.sendNotification()).rejects.toThrow('No users found for the selected roles.');
    });
    expect(result.current.message).toBe('Hello');
  });
});
