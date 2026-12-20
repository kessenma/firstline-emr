// apps/mobile/src/utils/adminSession.ts
//
// The phone's admin session (AdminContext): a short-lived mode an admin turns on, kept in
// storage. It belongs to one signed-in user and ends when that user signs out, loses the
// admin right, or leaves it idle.

/** Idle time after which the admin session ends. */
export const ADMIN_INACTIVITY_MS = 30 * 60 * 1000;
/** Longest an admin session lasts without a refresh. */
export const ADMIN_SESSION_LENGTH_MS = 24 * 60 * 60 * 1000;

export interface StoredAdminSession<U extends { userId: string } = { userId: string }, P = string> {
  adminUser: U;
  permissions: P[];
  lastActivity: number;
  expiresAt: number;
}

function parse(raw: unknown): Record<string, any> | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      const value = JSON.parse(raw);
      return value && typeof value === 'object' ? value : null;
    } catch {
      return null;
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, any>) : null;
}

/**
 * The stored admin session when it may go on for this user now, else null: only for a
 * signed-in admin, only the session that user started, not expired and not idle too long.
 */
export function usableAdminSession<S extends StoredAdminSession>(
  raw: unknown,
  user: { id?: string | null; isAdmin?: boolean } | null | undefined,
  now: number,
): S | null {
  if (!user?.id || !user.isAdmin) return null;
  const session = parse(raw);
  if (!session) return null;
  if (session.adminUser?.userId !== user.id) return null;
  if (typeof session.expiresAt !== 'number' || now > session.expiresAt) return null;
  if (typeof session.lastActivity !== 'number' || now - session.lastActivity > ADMIN_INACTIVITY_MS) {
    return null;
  }
  if (!Array.isArray(session.permissions)) return null;
  return session as S;
}
