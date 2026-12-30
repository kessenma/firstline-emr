// usePasswordResetViewModel: search reads `user.id` (the web once read `_id`), then the
// person's two-factor summary loads; a reset keeps the one-time code and reloads the summary.
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { CLINICIAN } from '@firstline/shared/user';

jest.mock('../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: jest.fn(() => 'admin-token') },
}));

jest.mock('../../../config', () => ({
  getBaseUrl: () => 'https://clinic.example.test',
}));

jest.mock('../../../utils/admin/adminApi', () => ({
  adminApi: {
    getTwoFactorSummary: jest.fn(),
    resetTwoFactor: jest.fn(),
    getTwoFactorResetRequests: jest.fn(),
    askTwoFactorReset: jest.fn(),
    decideTwoFactorReset: jest.fn(),
    makeTwoFactorResetCode: jest.fn(),
  },
}));

jest.mock('../../../utils/admin/userSectionsApi', () => ({
  clearSignInLimit: jest.fn(),
}));

import { usePasswordResetViewModel } from '../usePasswordResetViewModel';
import { adminApi } from '../../../utils/admin/adminApi';
import { clearSignInLimit } from '../../../utils/admin/userSectionsApi';

const clearLimitMock = clearSignInLimit as jest.Mock;

const api = adminApi as unknown as {
  getTwoFactorSummary: jest.Mock;
  resetTwoFactor: jest.Mock;
  getTwoFactorResetRequests: jest.Mock;
  askTwoFactorReset: jest.Mock;
  decideTwoFactorReset: jest.Mock;
  makeTwoFactorResetCode: jest.Mock;
};

// Low-entropy on purpose (secret scanners).
const USER_ID = '11111111-2222-4333-8444-555555555555';

const summary = {
  hasAuthenticator: true,
  passkeyCount: 1,
  telegramSignIn: false,
  backupCodesLeft: 3,
  pendingReset: null,
  isSelf: false,
};

function answerSearch() {
  (globalThis as any).fetch = jest.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      user: { id: USER_ID, firstName: 'Ana', lastName: 'Haddad', email: 'ana@example.org', accountType: CLINICIAN },
    }),
  });
}

async function findAna() {
  const hook = renderHook(() => usePasswordResetViewModel());
  act(() => hook.result.current.setSearchQuery('ana@'));
  await act(async () => {
    await hook.result.current.searchUser();
  });
  return hook;
}

describe('usePasswordResetViewModel two-factor part', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    answerSearch();
    api.getTwoFactorResetRequests.mockResolvedValue({ policy: 'any_admin', requests: [] });
  });

  it('loads the summary for the id the search answered', async () => {
    api.getTwoFactorSummary.mockResolvedValue(summary);
    const { result } = await findAna();

    expect(result.current.selectedUser?.id).toBe(USER_ID);
    await waitFor(() => expect(result.current.twoFactor).toEqual(summary));
    expect(api.getTwoFactorSummary).toHaveBeenCalledWith(USER_ID);
    expect((globalThis as any).fetch.mock.calls[0][0]).toBe(
      'https://clinic.example.test/api/admin/GET/forgot-password/user-search?email=ana%40',
    );
  });

  it('keeps the code after a reset and reloads the summary', async () => {
    api.getTwoFactorSummary.mockResolvedValue(summary);
    const { result } = await findAna();
    await waitFor(() => expect(result.current.twoFactor).not.toBeNull());

    const reset = {
      code: 'ABCDE-FGHJK',
      expiresAt: '2026-12-17T10:00:00Z',
      removed: { authenticator: true, passkeys: 1, backupCodes: 3 },
    };
    api.resetTwoFactor.mockResolvedValue(reset);
    api.getTwoFactorSummary.mockResolvedValue({
      ...summary,
      hasAuthenticator: false,
      passkeyCount: 0,
      backupCodesLeft: 0,
      pendingReset: { expiresAt: reset.expiresAt, createdAt: '2026-12-16T10:00:00Z' },
    });

    let ok = false;
    await act(async () => {
      ok = await result.current.resetTwoFactor();
    });

    expect(ok).toBe(true);
    expect(api.resetTwoFactor).toHaveBeenCalledWith(USER_ID);
    expect(result.current.twoFactorReset).toEqual(reset);
    await waitFor(() => expect(result.current.twoFactor?.pendingReset?.expiresAt).toBe(reset.expiresAt));

    act(() => result.current.clearTwoFactorReset());
    expect(result.current.twoFactorReset).toBeNull();
  });

  it("shows the server's reason when a reset is refused", async () => {
    api.getTwoFactorSummary.mockResolvedValue(summary);
    const { result } = await findAna();
    api.resetTwoFactor.mockRejectedValue(
      new Error(JSON.stringify({ error: "You can't reset your own two-factor sign-in. Ask another administrator." })),
    );

    let ok = true;
    await act(async () => {
      ok = await result.current.resetTwoFactor();
    });

    expect(ok).toBe(false);
    expect(result.current.twoFactorReset).toBeNull();
    expect(result.current.twoFactorError).toBe(
      "You can't reset your own two-factor sign-in. Ask another administrator.",
    );
  });

  it('forgets the person, summary and code on clear', async () => {
    api.getTwoFactorSummary.mockResolvedValue(summary);
    const { result } = await findAna();
    await waitFor(() => expect(result.current.twoFactor).not.toBeNull());

    act(() => result.current.clearSelectedUser());

    expect(result.current.selectedUser).toBeNull();
    expect(result.current.twoFactor).toBeNull();
    expect(result.current.twoFactorReset).toBeNull();
  });
});

describe('usePasswordResetViewModel with two administrators', () => {
  const REQUEST_ID = '66666666-7777-4888-8999-000000000000';
  const request = (over: Record<string, unknown>) => ({
    id: REQUEST_ID,
    status: 'pending',
    requestedBy: { id: 'a', name: 'Omar Khalil' },
    decidedBy: null,
    createdAt: '2026-12-16T10:00:00Z',
    decidedAt: null,
    expiresAt: '2026-12-17T10:00:00Z',
    canDecide: false,
    canMakeCode: false,
    ...over,
  });
  const waitingItem = {
    ...request({ canDecide: true }),
    user: { id: USER_ID, name: 'Ana Haddad', email: 'ana@example.org' },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    answerSearch();
    api.getTwoFactorResetRequests.mockResolvedValue({ policy: 'two_admins', requests: [waitingItem] });
  });

  it('lists the requests waiting, and opens a person from the list', async () => {
    api.getTwoFactorSummary.mockResolvedValue({ ...summary, policy: 'two_admins', request: request({ canDecide: true }) });
    const { result } = renderHook(() => usePasswordResetViewModel());
    await waitFor(() => expect(result.current.resetRequests).toHaveLength(1));

    await act(async () => {
      await result.current.searchUser('ana@example.org');
    });
    expect(result.current.searchQuery).toBe('ana@example.org');
    expect((globalThis as any).fetch.mock.calls[0][0]).toBe(
      'https://clinic.example.test/api/admin/GET/forgot-password/user-search?email=ana%40example.org',
    );
    await waitFor(() => expect(result.current.twoFactor?.request?.canDecide).toBe(true));
  });

  it('asks, approves and makes the code through the request routes', async () => {
    api.getTwoFactorSummary.mockResolvedValue({ ...summary, policy: 'two_admins', request: null });
    const { result } = await findAna();
    await waitFor(() => expect(result.current.twoFactor).not.toBeNull());

    api.askTwoFactorReset.mockResolvedValue({ request: request({}), notified: 2 });
    let ok = false;
    await act(async () => {
      ok = await result.current.askTwoFactorReset();
    });
    expect(ok).toBe(true);
    expect(api.askTwoFactorReset).toHaveBeenCalledWith(USER_ID);
    expect(api.resetTwoFactor).not.toHaveBeenCalled();

    api.getTwoFactorSummary.mockResolvedValue({ ...summary, policy: 'two_admins', request: request({ canDecide: true }) });
    await act(async () => {
      await result.current.loadTwoFactor();
    });
    api.decideTwoFactorReset.mockResolvedValue({ request: request({ status: 'approved' }) });
    await act(async () => {
      ok = await result.current.decideTwoFactorReset(true);
    });
    expect(ok).toBe(true);
    expect(api.decideTwoFactorReset).toHaveBeenCalledWith(REQUEST_ID, 'approve');

    api.getTwoFactorSummary.mockResolvedValue({
      ...summary,
      policy: 'two_admins',
      request: request({ status: 'approved', canMakeCode: true }),
    });
    await act(async () => {
      await result.current.loadTwoFactor();
    });
    const made = { code: 'ABCDE-FGHJK', expiresAt: '2026-12-17T10:00:00Z' };
    api.makeTwoFactorResetCode.mockResolvedValue(made);
    await act(async () => {
      ok = await result.current.makeTwoFactorCode();
    });
    expect(ok).toBe(true);
    expect(api.makeTwoFactorResetCode).toHaveBeenCalledWith(REQUEST_ID);
    expect(result.current.twoFactorReset).toEqual(made);
  });

  it("shows the server's reason when a step is refused", async () => {
    api.getTwoFactorSummary.mockResolvedValue({ ...summary, policy: 'two_admins', request: request({ canDecide: true }) });
    const { result } = await findAna();
    await waitFor(() => expect(result.current.twoFactor).not.toBeNull());
    api.decideTwoFactorReset.mockRejectedValue(
      new Error(JSON.stringify({ error: 'This request is no longer waiting.' })),
    );
    let ok = true;
    await act(async () => {
      ok = await result.current.decideTwoFactorReset(false);
    });
    expect(ok).toBe(false);
    expect(result.current.twoFactorError).toBe('This request is no longer waiting.');
  });
});

describe('usePasswordResetViewModel sign-in lock (admin parity M1b)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    answerSearch();
    api.getTwoFactorResetRequests.mockResolvedValue({ policy: 'any_admin', requests: [] });
  });

  it('clears the lock for the person found, then reads the summary again', async () => {
    api.getTwoFactorSummary.mockResolvedValue({
      ...summary,
      signInLimit: { failures: 6, waitUntil: null, locked: true },
    });
    const { result } = await findAna();
    await waitFor(() => expect(result.current.twoFactor?.signInLimit?.locked).toBe(true));

    clearLimitMock.mockResolvedValue({ ok: true, data: { success: true } });
    api.getTwoFactorSummary.mockResolvedValue({
      ...summary,
      signInLimit: { failures: 0, waitUntil: null, locked: false },
    });
    let ok = false;
    await act(async () => {
      ok = await result.current.clearSignInLock();
    });

    expect(ok).toBe(true);
    expect(clearLimitMock).toHaveBeenCalledWith(USER_ID);
    await waitFor(() => expect(result.current.twoFactor?.signInLimit?.locked).toBe(false));
  });

  it("shows the server's sentence when clearing is refused", async () => {
    api.getTwoFactorSummary.mockResolvedValue(summary);
    const { result } = await findAna();
    await waitFor(() => expect(result.current.twoFactor).not.toBeNull());
    clearLimitMock.mockResolvedValue({ ok: false, status: 403, message: 'Not available in the demo' });

    let ok = true;
    await act(async () => {
      ok = await result.current.clearSignInLock();
    });
    expect(ok).toBe(false);
    expect(result.current.twoFactorError).toBe('Not available in the demo');
  });
});
