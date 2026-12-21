import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { storageUtils } from '../utils/storage';
import type { AdminUser } from '@firstline/shared/admin';
import { AdminPermission } from '@firstline/shared/admin';
import { useAuth } from './AuthContext';
import {
  ADMIN_SESSION_LENGTH_MS,
  usableAdminSession,
  type StoredAdminSession,
} from '../utils/adminSession';

export { AdminPermission };

// Storage keys for admin-specific data (the last two are only removed, for older builds).
const ADMIN_STORAGE_KEYS = {
  ADMIN_SESSION: '@fajr_emr:admin_session',
  ADMIN_PERMISSIONS: '@fajr_emr:admin_permissions',
  ADMIN_LAST_ACTIVITY: '@fajr_emr:admin_last_activity',
} as const;

type AdminSession = StoredAdminSession<AdminUser, AdminPermission>;

interface AdminContextType {
  // Session state
  isAdmin: boolean;
  isAdminSessionActive: boolean;
  adminUser: AdminUser | null;
  permissions: AdminPermission[];

  // Session management
  initializeAdminSession: () => Promise<boolean>;
  refreshAdminSession: () => Promise<boolean>;
  endAdminSession: () => void;
  updateLastActivity: () => void;

  // Permission checking
  hasPermission: (permission: AdminPermission) => boolean;
  hasAnyPermission: (permissions: AdminPermission[]) => boolean;
  hasAllPermissions: (permissions: AdminPermission[]) => boolean;

  // Loading and error states
  isLoading: boolean;
  error: Error | null;
}

const AdminContext = createContext<AdminContextType | undefined>(undefined);

interface AdminProviderProps {
  children: React.ReactNode;
}

function saveSession(session: AdminSession): void {
  storageUtils.set(ADMIN_STORAGE_KEYS.ADMIN_SESSION, session);
}

function forgetStoredSession(): void {
  storageUtils.delete(ADMIN_STORAGE_KEYS.ADMIN_SESSION);
  storageUtils.delete(ADMIN_STORAGE_KEYS.ADMIN_PERMISSIONS);
  storageUtils.delete(ADMIN_STORAGE_KEYS.ADMIN_LAST_ACTIVITY);
}

/**
 * Admin flag and admin session of the signed-in user. Follows AuthContext: another user,
 * sign-out or an admin right removed on the server ends the admin session.
 */
export const AdminProvider: React.FC<AdminProviderProps> = ({ children }) => {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const isAdmin = !!user?.isAdmin;

  const [session, setSession] = useState<AdminSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // Follow the signed-in user: restore only that user's own, still valid admin session.
  useEffect(() => {
    setError(null);
    const stored = storageUtils.get(ADMIN_STORAGE_KEYS.ADMIN_SESSION);
    const usable = usableAdminSession<AdminSession>(
      stored,
      userId ? { id: userId, isAdmin } : null,
      Date.now(),
    );
    if (usable) {
      const touched = { ...usable, lastActivity: Date.now() };
      saveSession(touched);
      setSession(touched);
    } else {
      if (stored) forgetStoredSession();
      setSession(null);
    }
    setIsLoading(false);
  }, [userId, isAdmin]);

  const endAdminSession = useCallback(() => {
    forgetStoredSession();
    setSession(null);
  }, []);

  // Idle and expiry check while an admin session is on.
  useEffect(() => {
    if (!session) return;
    const interval = setInterval(() => {
      const stillUsable = usableAdminSession(
        storageUtils.get(ADMIN_STORAGE_KEYS.ADMIN_SESSION),
        userId ? { id: userId, isAdmin } : null,
        Date.now(),
      );
      if (!stillUsable) endAdminSession();
    }, 60_000);
    return () => clearInterval(interval);
  }, [session, userId, isAdmin, endAdminSession]);

  const initializeAdminSession = useCallback(async (): Promise<boolean> => {
    setError(null);
    if (!user || !user.isAdmin) {
      setError(new Error('User is not an admin'));
      return false;
    }
    const now = Date.now();
    const created: AdminSession = {
      adminUser: {
        id: user.id,
        userId: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        adminStartDate: new Date(now).toISOString(),
      },
      permissions: await fetchAdminPermissions(user.id),
      lastActivity: now,
      expiresAt: now + ADMIN_SESSION_LENGTH_MS,
    };
    saveSession(created);
    setSession(created);
    return true;
  }, [user]);

  const refreshAdminSession = useCallback(async (): Promise<boolean> => {
    if (!session) return false;
    const now = Date.now();
    const refreshed = { ...session, lastActivity: now, expiresAt: now + ADMIN_SESSION_LENGTH_MS };
    saveSession(refreshed);
    setSession(refreshed);
    return true;
  }, [session]);

  const updateLastActivity = useCallback(() => {
    if (!session) return;
    const touched = { ...session, lastActivity: Date.now() };
    saveSession(touched);
    setSession(touched);
  }, [session]);

  const permissions = useMemo(() => session?.permissions ?? [], [session]);

  const hasPermission = useCallback(
    (permission: AdminPermission) => permissions.includes(permission),
    [permissions],
  );
  const hasAnyPermission = useCallback(
    (perms: AdminPermission[]) => perms.some((p) => permissions.includes(p)),
    [permissions],
  );
  const hasAllPermissions = useCallback(
    (perms: AdminPermission[]) => perms.every((p) => permissions.includes(p)),
    [permissions],
  );

  const value = useMemo(
    () => ({
      isAdmin,
      isAdminSessionActive: !!session,
      adminUser: session?.adminUser ?? null,
      permissions,
      initializeAdminSession,
      refreshAdminSession,
      endAdminSession,
      updateLastActivity,
      hasPermission,
      hasAnyPermission,
      hasAllPermissions,
      isLoading,
      error,
    }),
    [
      isAdmin,
      session,
      permissions,
      initializeAdminSession,
      refreshAdminSession,
      endAdminSession,
      updateLastActivity,
      hasPermission,
      hasAnyPermission,
      hasAllPermissions,
      isLoading,
      error,
    ],
  );

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
};

/**
 * Hook to use admin context
 */
export const useAdmin = (): AdminContextType => {
  const context = useContext(AdminContext);
  if (context === undefined) {
    throw new Error('useAdmin must be used within an AdminProvider');
  }
  return context;
};

/**
 * Fetch admin permissions from API
 * TODO: Replace with actual API call
 */
async function fetchAdminPermissions(_userId: string): Promise<AdminPermission[]> {
  // For now, return all permissions
  // In production, fetch from API based on admin role
  return [
    AdminPermission.MANAGE_USERS,
    AdminPermission.MANAGE_ADMINS,
    AdminPermission.VIEW_ANALYTICS,
    AdminPermission.MANAGE_NOTIFICATIONS,
    AdminPermission.MANAGE_SETTINGS,
    AdminPermission.DELETE_DATA,
  ];
}

export default AdminContext;
