// The words and small rules of the phone admin's user sections (admin parity M1b).
import { CLINICIAN, TRIAGE } from '@firstline/shared/user';
import {
  approveConfirmText,
  callLogRow,
  dateFromIsoDay,
  editLogRows,
  filterCalls,
  isoDay,
  localPeopleSearch,
  missionChoiceLabel,
  pageLine,
  pendingAccountLines,
  personPlaceLine,
  telegramStatusLine,
} from '../userSections';
import type { AdminCallLog, AllUsersLogEntry, PendingAdminCreatedUser } from '../../../types/admin';

type Row = Record<string, unknown>;
interface Db {
  exec(sql: string): void;
  prepare(sql: string): { all(...params: unknown[]): Row[]; run(...params: unknown[]): unknown };
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string) => Db };

describe('person cards', () => {
  it('shows the countries with no city (sign-ups set none)', () => {
    expect(personPlaceLine(undefined, ['Lebanon'])).toBe('Lebanon');
    expect(personPlaceLine('', ['Lebanon', 'Jordan'])).toBe('Lebanon, Jordan');
    expect(personPlaceLine('Beirut', ['Lebanon'])).toBe('Beirut, Lebanon');
    expect(personPlaceLine('Beirut', [])).toBe('Beirut');
    expect(personPlaceLine(null, null)).toBeNull();
    expect(personPlaceLine(' ', ['', ' '])).toBeNull();
  });

  it("says a waiting account's Telegram link as the web does", () => {
    expect(telegramStatusLine(undefined)).toBeNull();
    expect(
      telegramStatusLine({ telegramLinked: null, telegramUsername: null, telegramFirstName: null }),
    ).toBe('Telegram: not connected');
    expect(
      telegramStatusLine({ telegramLinked: 'l', telegramUsername: 'noor', telegramFirstName: 'Noor' }),
    ).toBe('Telegram: connected as @noor');
    expect(
      telegramStatusLine({ telegramLinked: 'l', telegramUsername: null, telegramFirstName: 'Noor' }),
    ).toBe('Telegram: connected as Noor');
    expect(
      telegramStatusLine({ telegramLinked: 'l', telegramUsername: null, telegramFirstName: null }),
    ).toBe('Telegram: connected as (no username)');
  });

  it('names a mission with its country, and the approval says it', () => {
    expect(missionChoiceLabel({ name: 'Gaza 2026', country: 'Palestine' })).toBe('Gaza 2026 (Palestine)');
    expect(missionChoiceLabel({ name: 'Home', country: '' })).toBe('Home');
    expect(approveConfirmText(1, 'Noor Test', null)).toBe('Approve Noor Test?');
    // The web's words for the bulk approval (confirmRequests.ts approveSignupsRequest).
    expect(approveConfirmText(3, null, null)).toBe('Are you sure you want to approve 3 users?');
    expect(approveConfirmText(1, null, null)).toBe('Are you sure you want to approve 1 user?');
    expect(approveConfirmText(2, null, 'Gaza 2026 (Palestine)')).toBe(
      'Are you sure you want to approve 2 users? They also join the mission Gaza 2026 (Palestine).',
    );
  });
});

describe('create user', () => {
  it('sends a picked date as the day the phone shows', () => {
    expect(isoDay(new Date(1990, 0, 5))).toBe('1990-01-05');
    expect(isoDay(new Date(2001, 11, 31, 23, 59))).toBe('2001-12-31');
    expect(dateFromIsoDay('1990-01-05')?.getDate()).toBe(5);
    expect(isoDay(dateFromIsoDay('1990-01-05')!)).toBe('1990-01-05');
    expect(dateFromIsoDay('')).toBeNull();
    expect(dateFromIsoDay('1990-02-31')).toBeNull();
    expect(dateFromIsoDay('05/01/1990')).toBeNull();
  });

  it("lists a pending account's lines as the web's card", () => {
    const user: PendingAdminCreatedUser = {
      id: 'u1',
      firstName: 'Ana',
      lastName: 'Haddad',
      email: 'ana@example.org',
      accountType: CLINICIAN,
      doctorSpecialty: ['Spine'],
      emailSentDate: '2026-12-01T10:00:00Z',
      adminCreatedBy: { adminId: 'a', adminEmail: 'amira@example.org', adminName: 'Amira H', createdAt: 'x' },
      adminCreatedDate: '2026-12-01T09:00:00Z',
      followUpEmails: [{ sentBy: { adminId: 'a', adminEmail: 'e', adminName: 'n' }, sentAt: 's', emailType: 'follow-up' }],
    };
    const lines = pendingAccountLines(user, iso => `at ${iso.slice(0, 10)}`);
    expect(lines).toEqual([
      'Clinician · Spine',
      'Email sent: at 2026-12-01',
      'Created by: Amira H',
      'Created: at 2026-12-01',
      'Follow-ups sent: 1',
    ]);
    expect(
      pendingAccountLines({ ...user, accountType: TRIAGE, doctorSpecialty: null, emailSentDate: null, adminCreatedBy: null, adminCreatedDate: null, followUpEmails: [] }, () => ''),
    ).toEqual(['Triage', 'Email sent: Not sent']);
  });
});

describe('admin management search on the phone', () => {
  it('matches email, first, last and full name, approved people only, at most 10', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE users (id TEXT, email TEXT, first_name TEXT, last_name TEXT, authorized INTEGER)');
    const add = db.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)');
    add.run('a', 'sara@example.org', 'Sara', 'Ali', 1);
    add.run('b', 'omar@example.org', 'Omar', 'Khalil', 1);
    add.run('c', 'pending@example.org', 'Sara', 'Waiting', null);
    for (let i = 0; i < 12; i++) add.run(`k${i}`, `k${i}@example.org`, 'Karim', `N${i}`, 1);
    const run = (q: string) => {
      const { sql, params } = localPeopleSearch(q);
      return db.prepare(sql).all(...params).map(r => r.id);
    };
    expect(run('sara')).toEqual(['a']);
    expect(run('KHALIL')).toEqual(['b']);
    expect(run('sara ali')).toEqual(['a']);
    expect(run('omar@')).toEqual(['b']);
    expect(run('karim')).toHaveLength(10);
  });
});

describe('user logs', () => {
  it('reads each edit-log entry as whose profile, when, and sentences', () => {
    const entries: AllUsersLogEntry[] = [
      {
        id: 'e1',
        userId: 'u1',
        changedBy: 'admin-1',
        changedAt: '2026-12-01T10:00:00Z',
        changes: [{ field: 'firstName', oldValue: 'Sara', newValue: 'Sarah' }],
        isAdminAction: true,
        userName: 'Sarah Ali',
        userEmail: 'sarah@example.org',
      },
      {
        id: 'e2',
        userId: 'u2',
        changedBy: 'u2',
        changedAt: '2026-12-01T11:00:00Z',
        changes: [],
        isAdminAction: false,
      },
    ];
    const rows = editLogRows(entries, 'admin-1');
    expect(rows).toHaveLength(1);
    expect(rows[0].who).toBe('Sarah Ali · sarah@example.org');
    expect(rows[0].lines).toEqual(['First name changed from Sara to Sarah by you']);
    expect(editLogRows(entries, 'someone-else')[0].lines[0]).toMatch(/by an admin$/);
  });

  const call = (over: Partial<AdminCallLog>): AdminCallLog => ({
    callId: 'c1',
    kind: 'video',
    status: 'completed',
    isGroupCall: false,
    startedAt: '2026-12-01T10:00:00Z',
    answeredAt: null,
    endedAt: null,
    durationSeconds: 185,
    endReason: null,
    caller: { id: 'a', name: 'Sara Ali', email: 'sara@example.org', image: null, accountType: CLINICIAN },
    callees: [{ id: 'b', name: 'Omar Khalil', email: 'omar@example.org', image: null, accountType: TRIAGE }],
    ...over,
  });

  it('reads a call as people, kind, length and outcome', () => {
    expect(callLogRow(call({}))).toMatchObject({
      people: 'Sara Ali → Omar Khalil',
      detail: 'Video call · 3:05',
      status: 'Completed',
      attention: false,
    });
    expect(
      callLogRow(call({ kind: 'audio', status: 'missed', durationSeconds: 0, isGroupCall: true, endReason: 'no answer', callees: [] })),
    ).toMatchObject({ people: 'Sara Ali → no one', detail: 'Audio call · group · no answer', status: 'Missed', attention: true });
  });

  it('filters a loaded call page by a name or email', () => {
    const calls = [call({ callId: '1' }), call({ callId: '2', caller: null, callees: [] })];
    expect(filterCalls(calls, 'omar').map(c => c.callId)).toEqual(['1']);
    expect(filterCalls(calls, '  ').map(c => c.callId)).toEqual(['1', '2']);
  });

  it('says where the pager is', () => {
    expect(pageLine(2, 5, 112, 'entry', 'entries')).toBe('Page 2 of 5 · 112 entries');
    expect(pageLine(1, 0, 0, 'call')).toBe('Page 1 of 1 · 0 calls');
    expect(pageLine(1, 1, 1, 'call')).toBe('Page 1 of 1 · 1 call');
  });
});
