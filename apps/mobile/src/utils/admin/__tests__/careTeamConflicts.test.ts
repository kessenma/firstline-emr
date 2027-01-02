// careTeamConflicts: the phone builds the web's conflict list from its own synced rows, and
// settles one with the body the route reads (admin parity M6a).
jest.mock('../../../services/TokenStorage', () => ({
  TokenStorage: { getAuthToken: () => 'admin-token' },
}));
jest.mock('../../../config', () => ({
  getApiUrl: (endpoint = '') => `https://clinic.example.test/api${endpoint}`,
}));
jest.mock('../../../services/sessionEvents', () => ({
  sessionEvents: { emitUnauthorized: jest.fn() },
}));

import type { CareTeamConflict } from '@firstline/shared/patient';
import { CLINICIAN, TRIAGE } from '@firstline/shared/user';
import {
  CONFLICT_PATIENTS_SQL,
  CONFLICT_USERS_SQL,
  conflictIds,
  conflictItems,
  conflictPatientName,
  conflictPersonName,
  resolveCareTeamConflict,
  resolveConflictBody,
} from '../careTeamConflicts';

const conflict = (over: Partial<CareTeamConflict> = {}): CareTeamConflict => ({
  id: 'c1',
  patientId: 'p1',
  conflictingUserIds: ['u1', 'u2'],
  status: 'unresolved',
  createdAt: '2026-12-20 09:15:00.000Z',
  ...over,
});

const PATIENTS = [{ id: 'p1', first_name: 'Samir', last_name: 'Awad' }];
const USERS = [
  { id: 'u1', first_name: 'James', last_name: 'Lead', email: 'james@example.test', account_type: CLINICIAN },
  { id: 'u2', first_name: 'Sara', last_name: 'Other', email: 'sara@example.test', account_type: TRIAGE },
];

describe('conflictItems', () => {
  it("names the patient and each clinician from the phone's rows, in the web's shape", () => {
    const [item] = conflictItems([conflict()], PATIENTS, USERS);
    expect(item).toMatchObject({
      id: 'c1',
      patientId: 'p1',
      patientFirstName: 'Samir',
      patientLastName: 'Awad',
      status: 'unresolved',
      createdAt: '2026-12-20T09:15:00.000Z',
    });
    expect(item.conflictingUsers).toEqual([
      { id: 'u1', firstName: 'James', lastName: 'Lead', email: 'james@example.test', accountType: CLINICIAN },
      { id: 'u2', firstName: 'Sara', lastName: 'Other', email: 'sara@example.test', accountType: TRIAGE },
    ]);
  });

  it("keeps a conflict whose people this phone doesn't hold, and says so", () => {
    const [item] = conflictItems([conflict({ patientId: 'p9', conflictingUserIds: ['u9', 'u9', ''] })], PATIENTS, USERS);
    expect(item.conflictingUsers).toHaveLength(1);
    expect(conflictPersonName(item.conflictingUsers[0])).toBe('A clinician not on this phone');
    expect(conflictPatientName(item)).toBe('A patient not on this phone');
    expect(conflictPatientName({ patientFirstName: 'Samir', patientLastName: null })).toBe('Samir');
  });

  it('lists only open conflicts, newest first', () => {
    const items = conflictItems(
      [
        conflict({ id: 'old', createdAt: '2026-12-01 08:00:00Z' }),
        conflict({ id: 'done', status: 'resolved', createdAt: '2026-12-28 08:00:00Z' }),
        conflict({ id: 'new', createdAt: '2026-12-21 08:00:00Z' }),
      ],
      PATIENTS,
      USERS,
    );
    expect(items.map(i => i.id)).toEqual(['new', 'old']);
  });

  it('asks the local tables for each id once, as one JSON list', () => {
    const ids = conflictIds([conflict(), conflict({ id: 'c2', conflictingUserIds: ['u2', 'u3'] })]);
    expect(ids).toEqual({ patientIds: ['p1'], userIds: ['u1', 'u2', 'u3'] });
    // The statements run as written in SQLite (json_each), one parameter each.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE users (id TEXT, first_name TEXT, last_name TEXT, email TEXT, account_type TEXT)');
    db.exec('CREATE TABLE patients (id TEXT, first_name TEXT, last_name TEXT)');
    const addUser = db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)');
    addUser.run('u1', 'James', 'Lead', 'j@x.test', CLINICIAN);
    addUser.run('u4', 'No', 'One', 'n@x.test', TRIAGE);
    db.exec("INSERT INTO patients VALUES ('p1','Samir','Awad')");
    expect(db.prepare(CONFLICT_USERS_SQL).all(JSON.stringify(ids.userIds)).map((r: { id: string }) => r.id)).toEqual(['u1']);
    expect(db.prepare(CONFLICT_PATIENTS_SQL).all(JSON.stringify(ids.patientIds))).toHaveLength(1);
  });
});

describe('resolving', () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('sends the note only when there is one', () => {
    expect(resolveConflictBody('c1', 'u1', '  ')).toEqual({ conflictId: 'c1', winnerUserId: 'u1' });
    expect(resolveConflictBody('c1', 'u1', ' Senior surgeon ')).toEqual({
      conflictId: 'c1',
      winnerUserId: 'u1',
      resolutionNotes: 'Senior surgeon',
    });
  });

  it('posts to the route the web uses, and answers its refusal in its words', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, conflictId: 'c1', winnerUserId: 'u1' }),
    });
    expect(await resolveCareTeamConflict({ conflictId: 'c1', winnerUserId: 'u1' })).toMatchObject({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://clinic.example.test/api/patient/care-team/resolve-conflict');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer admin-token');
    expect(JSON.parse(init.body)).toEqual({ conflictId: 'c1', winnerUserId: 'u1' });

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      text: async () => JSON.stringify({ error: 'Conflict is already resolved' }),
    });
    expect(await resolveCareTeamConflict({ conflictId: 'c1', winnerUserId: 'u1' })).toEqual({
      ok: false,
      status: 400,
      message: 'Conflict is already resolved',
    });
  });
});
