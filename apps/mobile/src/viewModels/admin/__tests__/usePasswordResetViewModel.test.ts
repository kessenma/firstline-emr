// usePasswordResetViewModel: search reads `user.id` (the web once read `_id`), then the
// person's two-factor summary loads; a reset keeps the one-time code and reloads the summary.
import { act, renderHook, waitFor } from '@testing-library/react-native';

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
  },
}));

import { usePasswordResetViewModel } from '../usePasswordResetViewModel';
import { adminApi } from '../../../utils/admin/adminApi';

const api = adminApi as unknown as {
  getTwoFactorSummary: jest.Mock;
  resetTwoFactor: jest.Mock;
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
      user: { id: USER_ID, firstName: 'Ana', lastName: 'Haddad', email: 'ana@example.org', accountType: 'Doctor' },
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
