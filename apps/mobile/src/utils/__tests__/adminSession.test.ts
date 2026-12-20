import { ADMIN_INACTIVITY_MS, usableAdminSession } from '../adminSession';

describe('usableAdminSession', () => {
  const now = 1_000_000_000;
  const session = {
    adminUser: { userId: 'u1' },
    permissions: [],
    lastActivity: now,
    expiresAt: now + 1000,
  };
  const signedInAdmin = { id: 'u1', isAdmin: true };

  it('accepts the stored session of the signed-in admin, as object or JSON text', () => {
    expect(usableAdminSession(session, signedInAdmin, now)).toEqual(session);
    expect(usableAdminSession(JSON.stringify(session), signedInAdmin, now)).toEqual(session);
  });

  it('refuses it to anyone else, a non-admin or nobody', () => {
    expect(usableAdminSession(session, { id: 'u2', isAdmin: true }, now)).toBeNull();
    expect(usableAdminSession(session, { id: 'u1', isAdmin: false }, now)).toBeNull();
    expect(usableAdminSession(session, null, now)).toBeNull();
  });

  it('refuses an expired or idle session and junk', () => {
    expect(usableAdminSession(session, signedInAdmin, now + 1001)).toBeNull();
    const longLived = { ...session, expiresAt: now + ADMIN_INACTIVITY_MS * 2 };
    expect(usableAdminSession(longLived, signedInAdmin, now + ADMIN_INACTIVITY_MS + 1)).toBeNull();
    expect(usableAdminSession('not json', signedInAdmin, now)).toBeNull();
    expect(usableAdminSession(null, signedInAdmin, now)).toBeNull();
  });
});
