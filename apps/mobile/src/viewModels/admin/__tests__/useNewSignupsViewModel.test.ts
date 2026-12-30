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
const mockHideRows = jest.fn();

jest.mock('../../../hooks/powersync', () => ({
  usePowerSyncPagedList: (opts: { listSql: string; countSql: string }) => {
    mockSeen.listSql = opts.listSql;
    mockSeen.countSql = opts.countSql;
    return { items: [], hideRows: mockHideRows, refresh: jest.fn() };
  },
}));
jest.mock('../../../hooks/useSelection', () => ({
  useSelection: () => ({ clear: jest.fn(), selected: [], selectedIds: [] }),
}));
jest.mock('../../../db/specialtySql', () => ({ userRowsSelect: () => '*' }));
jest.mock('../../../utils/admin/adminApi', () => ({ adminApi: { approveUsers: jest.fn() } }));
jest.mock('../../../utils/admin/userSectionsApi', () => ({ fetchSignupTelegram: jest.fn() }));

import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useNewSignupsViewModel } from '../useNewSignupsViewModel';
import { adminApi } from '../../../utils/admin/adminApi';
import { fetchSignupTelegram } from '../../../utils/admin/userSectionsApi';

const approveMock = adminApi.approveUsers as jest.Mock;
const telegramMock = fetchSignupTelegram as jest.Mock;

beforeEach(() => {
  approveMock.mockReset().mockResolvedValue({ message: 'Users approved successfully' });
  telegramMock.mockReset().mockResolvedValue({ ok: false, status: 0, message: 'offline' });
});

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

// Admin parity M1b: the web's mission picker on approve, and the staff bot link of each
// waiting account (read from GET new-users when online; staff bot links don't sync).
describe('useNewSignupsViewModel approve and Telegram', () => {
  it('sends the chosen mission with the approval, as the web does', async () => {
    const { result } = renderHook(() => useNewSignupsViewModel());
    await act(async () => {
      await result.current.approveUsers(['u1', 'u2'], 'm-1');
    });
    expect(approveMock).toHaveBeenCalledWith({ userIds: ['u1', 'u2'], missionId: 'm-1' });
    expect(mockHideRows).toHaveBeenCalledWith(['u1', 'u2']);
  });

  it('sends no mission when none is chosen', async () => {
    const { result } = renderHook(() => useNewSignupsViewModel());
    await act(async () => {
      await result.current.approveUsers(['u1'], null);
    });
    expect(approveMock).toHaveBeenCalledWith({ userIds: ['u1'] });
  });

  it('keeps the Telegram links the server answers, by id', async () => {
    const link = { telegramLinked: 'l1', telegramUsername: 'noor', telegramFirstName: 'Noor' };
    telegramMock.mockResolvedValue({ ok: true, data: { u1: link } });
    const { result } = renderHook(() => useNewSignupsViewModel());
    await waitFor(() => expect(result.current.telegramById).toEqual({ u1: link }));
  });

  it('shows no Telegram line offline (the list still works)', async () => {
    const { result } = renderHook(() => useNewSignupsViewModel());
    await waitFor(() => expect(telegramMock).toHaveBeenCalled());
    expect(result.current.telegramById).toEqual({});
    expect(result.current.error).toBeFalsy();
  });
});
