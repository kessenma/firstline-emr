// useNewSignupsViewModel: New Signups lists the accounts still waiting (authorized IS NULL).
// A denied account (authorized = 0) belongs to Denied users; it showed in both lists, and
// approving it from here undid the denial. The web route (GET/new-users) and the statistics
// count the same way.
type Row = Record<string, unknown>;
interface Db {
  exec(sql: string): void;
  prepare(sql: string): { all(...params: unknown[]): Row[]; get(...params: unknown[]): Row; run(...params: unknown[]): unknown };
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string) => Db };

const mockSeen: { listSql?: string; countSql?: string } = {};

jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncPagedList: (opts: { listSql: string; countSql: string }) => {
    mockSeen.listSql = opts.listSql;
    mockSeen.countSql = opts.countSql;
    return { items: [], hideRows: jest.fn(), refresh: jest.fn() };
  },
}));
jest.mock('../../../hooks/useSelection', () => ({
  useSelection: () => ({ clear: jest.fn(), selected: [] }),
}));
jest.mock('../../../db/specialtySql', () => ({ userRowsSelect: () => '*' }));
jest.mock('../../../utils/admin/adminApi', () => ({ adminApi: {} }));

import { renderHook } from '@testing-library/react-native';
import { useNewSignupsViewModel } from '../useNewSignupsViewModel';

function seed(): Db {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, authorized INTEGER, denial_date TEXT, created_at TEXT)');
  const add = db.prepare('INSERT INTO users VALUES (?, ?, ?, ?)');
  add.run('waiting', null, null, '2026-12-20');
  add.run('denied', 0, '2026-12-21', '2026-12-19');
  add.run('approved', 1, null, '2026-12-18');
  return db;
}

describe('useNewSignupsViewModel list', () => {
  it('lists and counts only the accounts still waiting', () => {
    renderHook(() => useNewSignupsViewModel());
    const db = seed();
    const ids = db.prepare(mockSeen.listSql!).all(20).map((r) => r.id);
    expect(ids).toEqual(['waiting']);
    expect(db.prepare(mockSeen.countSql!).get().count).toBe(1);
  });
});
