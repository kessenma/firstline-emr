// The Profile screen's view model and account type / specialty changes (edge audit Phase 6):
// a non-admin's save never carries them, their open requests are loaded and a new request is
// shown at once; an admin's save sends them as before.

import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useProfileViewModel } from '../useProfileViewModel';
import { CLINICIAN } from '@firstline/shared/user';

jest.mock('../../../config', () => ({
  getApiUrl: (path = '') => `https://demo.example.org/api${path}`,
}));

jest.mock('../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: () => 'tok' },
}));

jest.mock('../../../contexts/AuthContext', () => {
  const auth = {
    user: { id: 'u1', accountType: require('@firstline/shared/user').CLINICIAN, isAdmin: false } as Record<string, unknown>,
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
  accountType: CLINICIAN,
  doctorSpecialty: ['Spine'],
  languages: ['English'],
  countries: ['Jordan'],
};

type Call = { url: string; init?: RequestInit };
let calls: Call[] = [];
let pendingRows: unknown[] = [];
let withdrawReply: ReturnType<typeof json>;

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
  withdrawReply = json(200, { message: 'Request withdrawn', outcome: 'withdrawn' });
  auth.user = { id: 'u1', accountType: CLINICIAN, isAdmin: false };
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
      const body = JSON.parse(String(init.body));
      if (body.removeSpecialty) {
        return json(200, {
          ...PROFILE,
          doctorSpecialty: PROFILE.doctorSpecialty.filter((s) => s !== body.removeSpecialty),
        });
      }
      return json(200, { ...PROFILE, ...body });
    }
    if (url.endsWith('/profile-update-requests/p1') && init?.method === 'PATCH') {
      return withdrawReply;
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
    auth.user = { id: 'u1', accountType: CLINICIAN, isAdmin: true };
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

describe('useProfileViewModel: withdraw and remove (follow-up)', () => {
  const OPEN = { id: 'p1', fieldName: 'accountType', requestedValue: 'Triage', status: 'pending', requestedAt: '2026-12-01' };

  it('withdrawing clears the open request and reloads the history', async () => {
    pendingRows = [OPEN];
    const { result } = renderHook(() => useProfileViewModel('u1'));
    await waitFor(() => expect(result.current.pendingRequests.accountType?.id).toBe('p1'));
    const key = result.current.logRefreshKey;
    let outcome: { ok: boolean; message: string } | undefined;
    await act(async () => {
      outcome = await result.current.withdrawRequest('accountType');
    });
    expect(outcome).toEqual({ ok: true, message: 'Request withdrawn.' });
    expect(result.current.pendingRequests.accountType).toBeUndefined();
    expect(result.current.logRefreshKey).toBe(key + 1);
    const sent = calls.find((c) => c.url.endsWith('/profile-update-requests/p1'));
    expect(sent?.init?.method).toBe('PATCH');
    expect(JSON.parse(String(sent?.init?.body))).toEqual({ action: 'withdraw' });
  });

  it('a refused withdrawal keeps the request and re-reads what the server has', async () => {
    pendingRows = [OPEN];
    withdrawReply = json(409, { error: 'An admin reviewed this request a moment ago. Reload to see it.' });
    const { result } = renderHook(() => useProfileViewModel('u1'));
    await waitFor(() => expect(result.current.pendingRequests.accountType?.id).toBe('p1'));
    const before = calls.filter((c) => c.url.endsWith('?status=pending')).length;
    let outcome: { ok: boolean; message: string } | undefined;
    await act(async () => {
      outcome = await result.current.withdrawRequest('accountType');
    });
    expect(outcome?.ok).toBe(false);
    expect(outcome?.message).toContain('reviewed');
    await waitFor(() =>
      expect(calls.filter((c) => c.url.endsWith('?status=pending')).length).toBe(before + 1),
    );
  });

  it('removing an own specialty updates the screen and the signed-in user', async () => {
    const { result } = renderHook(() => useProfileViewModel('u1'));
    await waitFor(() => expect(result.current.profile?.doctorSpecialty).toEqual(['Spine']));
    let outcome: { ok: boolean } | undefined;
    await act(async () => {
      outcome = await result.current.removeOwnSpecialty('Spine');
    });
    expect(outcome?.ok).toBe(true);
    expect(patches()).toEqual([{ removeSpecialty: 'Spine' }]);
    expect(result.current.profile?.doctorSpecialty).toEqual([]);
    expect(result.current.formData?.doctorSpecialty).toEqual([]);
    expect(auth.updateUser).toHaveBeenCalledWith(expect.objectContaining({ doctorSpecialty: [] }));
  });
});
