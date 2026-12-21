// The Profile screen's view model and account type / specialty changes (edge audit Phase 6):
// a non-admin's save never carries them, their open requests are loaded and a new request is
// shown at once; an admin's save sends them as before.

import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useProfileViewModel } from '../useProfileViewModel';

jest.mock('../../../config', () => ({
  getApiUrl: (path = '') => `https://demo.example.org/api${path}`,
}));

jest.mock('../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: () => 'tok' },
}));

jest.mock('../../../contexts/AuthContext', () => {
  const auth = {
    user: { id: 'u1', accountType: 'Doctor', isAdmin: false } as Record<string, unknown>,
    updateUser: jest.fn(async () => undefined),
  };
  return { __auth: auth, useAuth: () => auth };
});

const auth = jest.requireMock('../../../contexts/AuthContext').__auth as {
  user: Record<string, unknown>;
  updateUser: jest.Mock;
};

const PROFILE = {
  id: 'u1',
  firstName: 'Noor',
  lastName: 'Test',
  accountType: 'Doctor',
  doctorSpecialty: ['Spine'],
  languages: ['English'],
  countries: ['Jordan'],
};

type Call = { url: string; init?: RequestInit };
let calls: Call[] = [];
let pendingRows: unknown[] = [];

function json(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

beforeEach(() => {
  calls = [];
  pendingRows = [];
  auth.user = { id: 'u1', accountType: 'Doctor', isAdmin: false };
  auth.updateUser.mockClear();
  (global as any).fetch = jest.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.endsWith('/profile-update-requests?status=pending')) return json(200, { requests: pendingRows });
    if (url.endsWith('/profile-update-requests') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      return json(201, {
        request: { id: 'r9', fieldName: body.fieldName, requestedValue: body.requestedValue, status: 'pending' },
        replaced: false,
      });
    }
    if (url.endsWith('/user/u1') && init?.method === 'PATCH') {
      return json(200, { ...PROFILE, ...JSON.parse(String(init.body)) });
    }
    if (url.endsWith('/user/u1')) return json(200, PROFILE);
    return json(404, {});
  });
});

const patches = () => calls.filter((c) => c.init?.method === 'PATCH').map((c) => JSON.parse(String(c.init!.body)));

describe('useProfileViewModel: account type and specialties', () => {
  it('loads a non-admin\'s open requests', async () => {
    pendingRows = [{ id: 'p1', fieldName: 'accountType', requestedValue: 'Triage', status: 'pending', requestedAt: '2026-12-01' }];
    const { result } = renderHook(() => useProfileViewModel('u1'));
    await waitFor(() => expect(result.current.profile?.firstName).toBe('Noor'));
    await waitFor(() => expect(result.current.pendingRequests.accountType?.requestedValue).toBe('Triage'));
    expect(result.current.isAdmin).toBe(false);
    expect(result.current.pendingRequests.doctorSpecialty).toBeUndefined();
  });

  it('a non-admin\'s save never carries account type or specialties', async () => {
    const { result } = renderHook(() => useProfileViewModel('u1'));
    await waitFor(() => expect(result.current.formData).not.toBeNull());
    act(() => result.current.setIsEditing(true));
    act(() => result.current.updateFormData('firstName', 'Nora'));
    act(() => result.current.updateFormData('accountType', 'Triage'));
    act(() => result.current.updateFormData('doctorSpecialty', ['Spine', 'Foot & Ankle']));
    await act(async () => {
      await result.current.handleSave();
    });
    expect(patches()).toEqual([{ firstName: 'Nora' }]);
  });

  it('nothing else changed: nothing is sent', async () => {
    const { result } = renderHook(() => useProfileViewModel('u1'));
    await waitFor(() => expect(result.current.formData).not.toBeNull());
    act(() => result.current.setIsEditing(true));
    act(() => result.current.updateFormData('accountType', 'Triage'));
    await act(async () => {
      await result.current.handleSave();
    });
    expect(patches()).toEqual([]);
  });

  it('an admin\'s save sends them', async () => {
    auth.user = { id: 'u1', accountType: 'Doctor', isAdmin: true };
    const { result } = renderHook(() => useProfileViewModel('u1'));
    await waitFor(() => expect(result.current.formData).not.toBeNull());
    act(() => result.current.setIsEditing(true));
    act(() => result.current.updateFormData('accountType', 'Triage'));
    await act(async () => {
      await result.current.handleSave();
    });
    expect(patches()).toEqual([{ accountType: 'Triage' }]);
    // Admins don't ask for their open requests.
    expect(calls.some((c) => c.url.includes('profile-update-requests'))).toBe(false);
  });

  it('a sent request shows as pending at once', async () => {
    const { result } = renderHook(() => useProfileViewModel('u1'));
    await waitFor(() => expect(result.current.formData).not.toBeNull());
    let outcome: Awaited<ReturnType<typeof result.current.submitChangeRequest>> | undefined;
    await act(async () => {
      outcome = await result.current.submitChangeRequest('doctorSpecialty', ['Foot & Ankle']);
    });
    expect(outcome?.ok).toBe(true);
    expect(result.current.pendingRequests.doctorSpecialty).toEqual({
      id: 'r9',
      fieldName: 'doctorSpecialty',
      requestedValue: ['Foot & Ankle'],
      status: 'pending',
    });
    // The profile itself is unchanged until an admin approves.
    expect(result.current.profile?.doctorSpecialty).toEqual(['Spine']);
    expect(patches()).toEqual([]);
  });
});
