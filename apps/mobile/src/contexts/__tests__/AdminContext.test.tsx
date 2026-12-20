// AdminContext follows the signed-in user in AuthContext (edge audit ST-22): its admin flag
// and admin session belong to that user and end on sign-out, another user or a removed right.
import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { AdminProvider, useAdmin, AdminPermission } from '../AdminContext';

jest.mock('../../utils/storage', () => {
  const memory = new Map<string, unknown>();
  return {
    storageUtils: {
      get: jest.fn((key: string) => (memory.has(key) ? memory.get(key) : null)),
      set: jest.fn((key: string, value: unknown) => memory.set(key, value)),
      delete: jest.fn((key: string) => memory.delete(key)),
    },
    __memory: memory,
  };
});
jest.mock('../AuthContext', () => {
  const auth = { current: { user: null as any } };
  return { useAuth: () => auth.current, __auth: auth };
});

const { storageUtils, __memory: memory } = jest.requireMock('../../utils/storage');
const { __auth: auth } = jest.requireMock('../AuthContext');

const SESSION_KEY = '@fajr_emr:admin_session';
const admin = { id: '123', email: 'admin@test.com', firstName: 'Admin', lastName: 'User', isAdmin: true };
const regular = { id: '456', email: 'user@test.com', firstName: 'Regular', lastName: 'User', isAdmin: false };

function storedSession(userId: string, overrides: Record<string, unknown> = {}) {
  return {
    adminUser: { id: userId, userId, firstName: 'Admin', lastName: 'User', email: 'admin@test.com' },
    permissions: [AdminPermission.MANAGE_USERS],
    lastActivity: Date.now(),
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    ...overrides,
  };
}

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AdminProvider>{children}</AdminProvider>
);

async function renderAdmin() {
  const hook = renderHook(() => useAdmin(), { wrapper });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  return hook;
}

beforeEach(() => {
  memory.clear();
  jest.clearAllMocks();
  auth.current = { user: null };
});

describe('admin status', () => {
  it('identifies an admin user', async () => {
    auth.current = { user: admin };
    const { result } = await renderAdmin();
    expect(result.current.isAdmin).toBe(true);
  });

  it('identifies a non-admin user', async () => {
    auth.current = { user: regular };
    const { result } = await renderAdmin();
    expect(result.current.isAdmin).toBe(false);
  });

  it('handles no user', async () => {
    const { result } = await renderAdmin();
    expect(result.current.isAdmin).toBe(false);
    expect(result.current.isAdminSessionActive).toBe(false);
  });

  it('follows the signed-in user instead of reading it once', async () => {
    const { result, rerender } = await renderAdmin();
    expect(result.current.isAdmin).toBe(false);

    auth.current = { user: admin };
    rerender({});
    expect(result.current.isAdmin).toBe(true);
  });
});

describe('admin session', () => {
  beforeEach(() => {
    auth.current = { user: admin };
  });

  it('starts, refreshes and ends', async () => {
    const { result } = await renderAdmin();

    let started = false;
    await act(async () => {
      started = await result.current.initializeAdminSession();
    });
    expect(started).toBe(true);
    expect(result.current.isAdminSessionActive).toBe(true);
    expect(result.current.adminUser?.userId).toBe(admin.id);
    expect(storageUtils.set).toHaveBeenCalledWith(SESSION_KEY, expect.any(Object));

    let refreshed = false;
    await act(async () => {
      refreshed = await result.current.refreshAdminSession();
    });
    expect(refreshed).toBe(true);

    act(() => {
      result.current.endAdminSession();
    });
    expect(result.current.isAdminSessionActive).toBe(false);
    expect(result.current.adminUser).toBeNull();
    expect(memory.has(SESSION_KEY)).toBe(false);
  });

  it('is refused to a non-admin', async () => {
    auth.current = { user: regular };
    const { result } = await renderAdmin();
    let started = true;
    await act(async () => {
      started = await result.current.initializeAdminSession();
    });
    expect(started).toBe(false);
    expect(result.current.isAdminSessionActive).toBe(false);
  });

  it('checks permissions', async () => {
    const { result } = await renderAdmin();
    await act(async () => {
      await result.current.initializeAdminSession();
    });
    expect(result.current.hasPermission(AdminPermission.MANAGE_USERS)).toBe(true);
    expect(
      result.current.hasAnyPermission([AdminPermission.MANAGE_USERS, AdminPermission.VIEW_ANALYTICS]),
    ).toBe(true);
    expect(
      result.current.hasAllPermissions([AdminPermission.MANAGE_USERS, AdminPermission.VIEW_ANALYTICS]),
    ).toBe(true);
  });

  it("restores the user's own valid session", async () => {
    memory.set(SESSION_KEY, storedSession(admin.id));
    const { result } = await renderAdmin();
    expect(result.current.isAdminSessionActive).toBe(true);
    expect(result.current.adminUser?.userId).toBe(admin.id);
  });

  it('does not restore an expired session', async () => {
    memory.set(SESSION_KEY, storedSession(admin.id, { expiresAt: Date.now() - 1000 }));
    const { result } = await renderAdmin();
    expect(result.current.isAdminSessionActive).toBe(false);
    expect(memory.has(SESSION_KEY)).toBe(false);
  });

  it("never gives one user another user's admin session", async () => {
    memory.set(SESSION_KEY, storedSession('someone-else'));
    const { result } = await renderAdmin();
    expect(result.current.isAdminSessionActive).toBe(false);
  });

  it('ends on sign-out and when the admin right is removed', async () => {
    const { result, rerender } = await renderAdmin();
    await act(async () => {
      await result.current.initializeAdminSession();
    });
    expect(result.current.isAdminSessionActive).toBe(true);

    auth.current = { user: { ...admin, isAdmin: false } };
    rerender({});
    expect(result.current.isAdmin).toBe(false);
    expect(result.current.isAdminSessionActive).toBe(false);

    auth.current = { user: admin };
    rerender({});
    await act(async () => {
      await result.current.initializeAdminSession();
    });
    auth.current = { user: null };
    rerender({});
    expect(result.current.isAdminSessionActive).toBe(false);
    expect(memory.has(SESSION_KEY)).toBe(false);
  });
});
