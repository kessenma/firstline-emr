// useAppearanceViewModel (admin parity M6d): the web's Appearance rules on the phone. A colour
// close to a status colour asks first (once), a save sends the web's body and makes this phone
// take the new colours, a logo goes up as a file and the screen follows the answer, and a demo
// sends no file.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { installRecordingFormData, partsOf } from '../../../testing/recordingFormData';

jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'admin-token' } }));
jest.mock('../../../config', () => ({ getApiUrl: (p = '') => `https://clinic.example.test/api${p}` }));
jest.mock('../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));
jest.mock('../../../services/OrgProfileService', () => ({
  orgProfileStore: { refresh: jest.fn(() => Promise.resolve()) },
}));
const mockUploadAllowed = jest.fn();
jest.mock('../../../services/demoUploads', () => ({ assertUploadAllowed: () => mockUploadAllowed() }));

import { useAppearanceViewModel } from '../useAppearanceViewModel';
import { orgProfileStore } from '../../../services/OrgProfileService';
import { DemoBlockedError } from '../../../utils/demoBlocked';

const BASE = 'https://clinic.example.test/api';
const fetchMock = jest.fn();

function answer(status: number, body: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  });
}

const profile = (over: Record<string, unknown> = {}) => ({
  profile: {
    displayName: 'Amman Surgical',
    logoUrls: null,
    logoVariants: null,
    primaryColor: '#0f766e',
    secondaryColor: null,
    brandPatientPages: false,
    ...over,
  },
  suggestedColors: [],
});

let restoreFormData: () => void;
beforeEach(() => {
  fetchMock.mockReset();
  mockUploadAllowed.mockReset();
  (orgProfileStore.refresh as jest.Mock).mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
  restoreFormData = installRecordingFormData();
});
afterEach(() => restoreFormData());

async function loaded(first = profile()) {
  fetchMock.mockReturnValueOnce(answer(200, first));
  const hook = renderHook(() => useAppearanceViewModel());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

describe('useAppearanceViewModel', () => {
  it('fills the form from the saved profile; nothing to save until something changes', async () => {
    const { result } = await loaded();
    expect(result.current.form).toEqual({ primaryColor: '#0f766e', secondaryColor: '', brandPatientPages: false });
    expect(result.current.changed).toBe(false);
    expect(result.current.picked).toBe(true);
    act(() => result.current.setForm({ secondaryColor: '#b45309' }));
    expect(result.current.changed).toBe(true);
    // The preview follows the typing at once (orgTheme of the picks).
    expect(result.current.theme.light.brandAccent).toBeTruthy();
  });

  it('saves the web body, says so, and makes this phone take the colours', async () => {
    const { result } = await loaded();
    act(() => result.current.setForm({ secondaryColor: '#b45309', brandPatientPages: true }));
    fetchMock
      .mockReturnValueOnce(answer(200, { ok: true }))
      .mockReturnValueOnce(answer(200, profile({ secondaryColor: '#b45309', brandPatientPages: true })));
    await act(async () => result.current.save());
    await waitFor(() => expect(result.current.notice?.kind).toBe('saved'));
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe(`${BASE}/admin/POST/org-profile`);
    expect(JSON.parse(init.body)).toEqual({ primaryColor: '#0f766e', secondaryColor: '#b45309', brandPatientPages: true });
    expect(orgProfileStore.refresh).toHaveBeenCalled();
    expect(result.current.changed).toBe(false);
  });

  it('asks first for a colour close to the error red, and not again once that is saved', async () => {
    const { result } = await loaded();
    act(() => result.current.setForm({ primaryColor: '#dc2626' }));
    act(() => result.current.save());
    expect(result.current.confirming).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    act(() => result.current.cancelConfirm());
    expect(result.current.confirming).toBe(false);

    fetchMock
      .mockReturnValueOnce(answer(200, { ok: true }))
      .mockReturnValueOnce(answer(200, profile({ primaryColor: '#dc2626' })));
    act(() => result.current.save());
    await act(async () => result.current.confirmSave());
    await waitFor(() => expect(result.current.notice?.kind).toBe('saved'));
    expect(result.current.confirming).toBe(false);

    // Saved with the same warning: toggling another field saves without asking.
    act(() => result.current.setForm({ brandPatientPages: true }));
    fetchMock
      .mockReturnValueOnce(answer(200, { ok: true }))
      .mockReturnValueOnce(answer(200, profile({ primaryColor: '#dc2626', brandPatientPages: true })));
    await act(async () => result.current.save());
    expect(result.current.confirming).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('shows the field errors of a refused save beside the fields', async () => {
    const { result } = await loaded();
    act(() => result.current.setForm({ primaryColor: '#12' }));
    fetchMock.mockReturnValueOnce(
      answer(400, { message: 'Check the highlighted fields.', errors: { primaryColor: 'Use a color like #1a2b3c.' } }),
    );
    await act(async () => result.current.save());
    await waitFor(() => expect(result.current.errors.primaryColor).toBe('Use a color like #1a2b3c.'));
    expect(result.current.notice).toEqual({ kind: 'error', text: 'Not saved: Check the highlighted fields.' });
    expect(orgProfileStore.refresh).not.toHaveBeenCalled();
  });

  it('reset clears both picks and waits for Save', async () => {
    const { result } = await loaded();
    act(() => result.current.reset());
    expect(result.current.form.primaryColor).toBe('');
    expect(result.current.resetPending).toBe(true);
    expect(result.current.changed).toBe(true);
  });

  it('uploads a square logo as a file, shows the padded note and the logo colours, and keeps typed colours', async () => {
    const { result } = await loaded();
    act(() => result.current.setForm({ secondaryColor: '#4338ca' }));
    fetchMock
      .mockReturnValueOnce(answer(200, { ok: true, padded: true, suggestedColors: ['#0a0a0a'] }))
      .mockReturnValueOnce(
        answer(200, { ...profile({ logoUrls: { '512': '/api/org/logo/512?v=n' } }), suggestedColors: ['#0a0a0a'] }),
      );
    await act(async () =>
      result.current.uploadLogo({ uri: 'file:///tmp/logo.png', name: 'logo.png', type: 'image/png' }, 'square'),
    );
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe(`${BASE}/admin/POST/org-logo`);
    expect(partsOf(init.body)).toEqual([
      { uri: 'file:///tmp/logo.png', name: 'logo.png', type: 'image/png', fieldName: 'file' },
    ]);
    expect(result.current.paddedNotice).toBe(true);
    expect(result.current.suggested).toEqual(['#0a0a0a']);
    expect(result.current.profile?.logoUrls).toEqual({ '512': '/api/org/logo/512?v=n' });
    expect(result.current.form.secondaryColor).toBe('#4338ca');
    expect(orgProfileStore.refresh).toHaveBeenCalled();
  });

  it('sends no file on a demo and says why', async () => {
    const { result } = await loaded();
    mockUploadAllowed.mockImplementation(() => {
      throw new DemoBlockedError();
    });
    await act(async () =>
      result.current.uploadLogo({ uri: 'file:///tmp/logo.png', name: 'logo.png', type: 'image/png' }, 'wide'),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.notice?.kind).toBe('error');
  });

  it('removes a logo and says what pages show instead; a refusal says why', async () => {
    const { result } = await loaded(profile({ logoVariants: { wide: '/api/org/logo/wide?v=1' } }));
    fetchMock.mockReturnValueOnce(answer(500, { message: 'Could not remove the logo.' }));
    await act(async () => result.current.removeLogo('wide'));
    expect(result.current.notice).toEqual({ kind: 'error', text: 'Logo not removed: Could not remove the logo.' });

    fetchMock.mockReturnValueOnce(answer(200, { ok: true })).mockReturnValueOnce(answer(200, profile()));
    await act(async () => result.current.removeLogo('wide'));
    expect(fetchMock.mock.calls[2][1].method).toBe('DELETE');
    expect(result.current.notice?.text).toBe('Logo removed. Pages use the square logo there again.');
    expect(result.current.profile?.logoVariants).toBeNull();
  });

  it('says why when the profile can not be loaded', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useAppearanceViewModel());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.loadError).toMatch(/Couldn't reach the server/);
  });
});
