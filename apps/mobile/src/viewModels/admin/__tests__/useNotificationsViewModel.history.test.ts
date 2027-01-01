// useNotificationsViewModel, history: an admin's phone receives admin_notifications without
// recipients (no notify_doctors / notify_triage on the server table or in the sync rules;
// targeting lives in notification_recipients, which isn't synced). The history showed
// "Recipients: None" on every item and never the sender. It now names the sender from the
// synced sender_id and the synced users rows, and carries no recipients.
import { renderHook, waitFor } from '@testing-library/react-native';

type Row = Record<string, unknown>;
interface Db {
  exec(sql: string): void;
  prepare(sql: string): { all(...params: unknown[]): Row[]; run(...params: unknown[]): unknown };
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string) => Db };

const mockDb: { current: Db | null } = { current: null };

jest.mock('../../../hooks/powersync', () => ({
  usePowerSync: () => ({ isInitialized: true }),
  usePowerSyncQuery: (sql: string) => {
    try {
      return { data: mockDb.current!.prepare(sql).all(), error: null, loading: false, isRefetching: false, refetch: jest.fn() };
    } catch (error) {
      return { data: undefined, error, loading: false, isRefetching: false, refetch: jest.fn() };
    }
  },
}));
jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 't' } }));
jest.mock('../../../config', () => ({ getBaseUrl: () => 'https://clinic.example.test' }));
jest.mock('../../../services/demoUploads', () => ({ assertUploadAllowed: jest.fn() }));

import { useNotificationsViewModel } from '../useNotificationsViewModel';

/** The columns the sync rules send an admin (global bucket), and the users columns. */
function seed(): Db {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE admin_notifications (id TEXT PRIMARY KEY, message TEXT, description TEXT,
    type TEXT, sender_id TEXT, action_url TEXT, links TEXT, images TEXT, created_at TEXT)`);
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, first_name TEXT, last_name TEXT, email TEXT)');
  db.prepare('INSERT INTO users VALUES (?, ?, ?, ?)').run('u1', 'Omar', 'Haddad', 'omar@example.org');
  const add = db.prepare(
    'INSERT INTO admin_notifications (id, message, type, sender_id, created_at) VALUES (?, ?, ?, ?, ?)',
  );
  add.run('n1', 'Clinic closed Friday', 'announcement', 'u1', '2026-12-20 10:00:00Z');
  add.run('n2', 'Server moved', 'alert', 'gone', '2026-12-19 10:00:00Z');
  return db;
}

describe('useNotificationsViewModel history', () => {
  beforeEach(() => {
    mockDb.current = seed();
  });

  it('reads only synced columns and names the sender', async () => {
    const { result } = renderHook(() => useNotificationsViewModel());
    await waitFor(() => expect(result.current.notifications).toHaveLength(2));
    expect(result.current.error).toBeNull();
    const [first, second] = result.current.notifications;
    expect(first).toMatchObject({ id: 'n1', senderName: 'Omar Haddad' });
    expect(second.senderName).toBeUndefined();
  });

  it('carries no recipients, which the phone never receives', async () => {
    const { result } = renderHook(() => useNotificationsViewModel());
    await waitFor(() => expect(result.current.notifications).toHaveLength(2));
    for (const item of result.current.notifications) {
      expect(item).not.toHaveProperty('notifyDoctors');
      expect(item).not.toHaveProperty('notifyTriage');
    }
  });
});
