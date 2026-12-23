// Follow-up rules: removing one's own specialty, closing requests, the readable profile log and
// the re-approval window.
import { describe, expect, test } from 'bun:test';
import {
  LAST_SPECIALTY_HINT,
  PROFILE_REQUEST_STATUSES,
  REQUEST_OUTCOMES,
  REQUEST_OUTCOME_LABELS,
  REQUEST_SUPERSEDED_NOTE,
  REQUEST_WITHDRAWN_NOTE,
  canRemoveSpecialty,
  choiceState,
  closedAsAsked,
  closedMatchFrom,
  closedRequestLabel,
  isProfileRequestStatus,
  isSpecialtyRemovalOnly,
  profileLogChangeNote,
  profileRequestPath,
  removesLastSpecialty,
  requestOutcome,
  requestStatusLabel,
  requestsByOutcome,
} from './profileChanges';
import {
  appendLogPage,
  describeLogValue,
  formatLogTime,
  parseLogPage,
  profileLogLimit,
  profileLogLines,
  profileLogPath,
  PROFILE_LOG_MAX_LIMIT,
  PROFILE_LOG_PAGE_SIZE,
  type ProfileLogEntry,
} from './profileLog';
import { DENIAL_RESTORE_DAYS, DENY_CONSEQUENCES_NOTE, withinRestoreWindow } from './accountDenial';
import { CLINICIAN } from './accountTypes';

describe('a doctor keeps a specialty', () => {
  test('emptying a Doctor list is refused; other types and fuller lists are not', () => {
    expect(removesLastSpecialty(CLINICIAN, ['Spine'], [])).toBe(true);
    expect(removesLastSpecialty(CLINICIAN, 'Spine', [])).toBe(true);
    expect(removesLastSpecialty(CLINICIAN, ['Spine', 'Hand & Upper Extremity'], ['Spine'])).toBe(false);
    expect(removesLastSpecialty('Triage', ['Spine'], [])).toBe(false);
    // Older data: a Doctor stored without a specialty can still save other fields.
    expect(removesLastSpecialty(CLINICIAN, [], [])).toBe(false);
  });

  test('the remove control', () => {
    expect(canRemoveSpecialty(CLINICIAN, ['Spine'])).toBe(false);
    expect(canRemoveSpecialty(CLINICIAN, ['Spine', 'Hand & Upper Extremity'])).toBe(true);
    expect(canRemoveSpecialty('Triage', ['Spine'])).toBe(true);
    expect(LAST_SPECIALTY_HINT.length).toBeLessThan(80);
  });

  test('a request for no specialty is not offered', () => {
    expect(choiceState('doctorSpecialty', ['Spine'], null, [])).toEqual({
      canSend: false,
      hint: 'Choose at least one specialty.',
    });
  });
});

describe('removing one of your own specialties', () => {
  test('a smaller list made only of stored specialties is a removal', () => {
    expect(isSpecialtyRemovalOnly(['Spine', 'Foot & Ankle'], ['Spine'])).toBe(true);
    expect(isSpecialtyRemovalOnly(['Spine'], [])).toBe(true);
    expect(isSpecialtyRemovalOnly('Spine', [])).toBe(true);
  });

  test('adding, swapping or keeping the same list is not', () => {
    expect(isSpecialtyRemovalOnly(['Spine'], ['Spine', 'Foot & Ankle'])).toBe(false);
    expect(isSpecialtyRemovalOnly(['Spine', 'Foot & Ankle'], ['Hand & Upper Extremity'])).toBe(false);
    expect(isSpecialtyRemovalOnly(['Spine'], ['Spine'])).toBe(false);
    expect(isSpecialtyRemovalOnly([], [])).toBe(false);
    expect(isSpecialtyRemovalOnly(['Spine'], null)).toBe(false);
    expect(isSpecialtyRemovalOnly(['Spine'], { a: 1 })).toBe(false);
  });
});

describe('how a request ended', () => {
  test('the withdrawn and closed statuses read as themselves', () => {
    expect(requestOutcome({ status: 'withdrawn' })).toBe('withdrawn');
    expect(requestOutcome({ status: 'closed' })).toBe('closed');
    expect(REQUEST_OUTCOME_LABELS.closed).toBe('Closed by a direct change');
  });

  test('rows older servers wrote with the fixed notes still read right', () => {
    expect(requestOutcome({ status: 'pending' })).toBe('pending');
    expect(requestOutcome({ status: 'approved', reviewNotes: null })).toBe('approved');
    expect(requestOutcome({ status: 'denied', reviewNotes: 'No licence' })).toBe('declined');
    expect(requestOutcome({ status: 'denied', reviewNotes: REQUEST_WITHDRAWN_NOTE })).toBe('withdrawn');
    expect(requestOutcome({ status: 'denied', reviewNotes: REQUEST_SUPERSEDED_NOTE })).toBe('closed');
    expect(requestOutcome({ status: 'approved', reviewNotes: REQUEST_SUPERSEDED_NOTE })).toBe('closed');
  });

  test('admin totals count withdrawn and closed apart from decisions', () => {
    const rows = [
      { status: 'pending' },
      { status: 'approved' },
      { status: 'denied', reviewNotes: 'No' },
      { status: 'withdrawn' },
      { status: 'denied', reviewNotes: REQUEST_WITHDRAWN_NOTE },
      { status: 'closed' },
      { status: 'approved', reviewNotes: REQUEST_SUPERSEDED_NOTE },
    ];
    const by = requestsByOutcome(rows);
    expect(REQUEST_OUTCOMES.map((o) => by[o].length)).toEqual([1, 1, 1, 2, 2]);
  });

  test('a closed request says whether the direct change set what was asked', () => {
    expect(closedAsAsked('accountType', CLINICIAN, CLINICIAN)).toBe(true);
    expect(closedAsAsked('accountType', CLINICIAN, 'Triage')).toBe(false);
    // Specialties compare as a set.
    expect(closedAsAsked('doctorSpecialty', ['Spine', 'Foot & Ankle'], ['Foot & Ankle', 'Spine'])).toBe(true);
    expect(closedAsAsked('doctorSpecialty', ['Spine', 'Foot & Ankle'], ['Spine'])).toBe(false);

    expect(closedRequestLabel(true)).toBe('Closed: changed as asked');
    expect(closedRequestLabel(false)).toBe('Closed: changed differently');
    expect(closedRequestLabel(null)).toBe('Closed');
    expect(closedRequestLabel(undefined)).toBe('Closed');

    expect(requestStatusLabel({ status: 'closed', closedMatch: true })).toBe('Closed: changed as asked');
    expect(requestStatusLabel({ status: 'closed', closedMatch: false })).toBe('Closed: changed differently');
    expect(requestStatusLabel({ status: 'closed' })).toBe('Closed');
    // An older server's row (fixed note, no column) reads as plain closed.
    expect(requestStatusLabel({ status: 'denied', reviewNotes: REQUEST_SUPERSEDED_NOTE })).toBe('Closed');
    // Other statuses keep their labels; a stray value on them changes nothing.
    expect(requestStatusLabel({ status: 'approved', closedMatch: true })).toBe('Approved');
    expect(requestStatusLabel({ status: 'denied', reviewNotes: 'No' })).toBe('Declined');
    expect(requestStatusLabel({ status: 'withdrawn' })).toBe('Withdrawn');
  });

  test('the stored value reads back from Postgres (boolean) and phones (1/0)', () => {
    expect(closedMatchFrom(true)).toBe(true);
    expect(closedMatchFrom(1)).toBe(true);
    expect(closedMatchFrom(false)).toBe(false);
    expect(closedMatchFrom(0)).toBe(false);
    expect(closedMatchFrom(null)).toBe(null);
    expect(closedMatchFrom(undefined)).toBe(null);
    expect(closedMatchFrom('yes')).toBe(null);
  });

  test('the status list', () => {
    expect([...PROFILE_REQUEST_STATUSES]).toEqual(['pending', 'approved', 'denied', 'withdrawn', 'closed']);
    expect(isProfileRequestStatus('closed')).toBe(true);
    expect(isProfileRequestStatus('superseded')).toBe(false);
  });

  test('notes for the admin views', () => {
    expect(
      profileLogChangeNote({ field: 'accountType', oldValue: CLINICIAN, newValue: CLINICIAN, decision: 'withdrawn', requestedValue: 'Triage' }),
    ).toBe('Request withdrawn (asked for: Triage)');
    expect(
      profileLogChangeNote({ field: 'accountType', oldValue: CLINICIAN, newValue: CLINICIAN, decision: 'superseded', requestedValue: 'Triage' }),
    ).toBe('Open request closed by this change (asked for: Triage)');
  });

  test('route of one request', () => {
    expect(profileRequestPath('a b')).toBe('/profile-update-requests/a%20b');
  });
});

const ADMIN = 'admin-1';
const ME = 'me-1';
const entry = (changes: ProfileLogEntry['changes'], extra: Partial<ProfileLogEntry> = {}): ProfileLogEntry => ({
  id: 'e1',
  userId: ME,
  changedBy: ADMIN,
  changedByName: 'Amira Haddad',
  changedAt: '2026-12-20T10:00:00.000Z',
  isAdminAction: true,
  changes,
  ...extra,
});

describe('profile log lines', () => {
  test('a direct change names the admin', () => {
    expect(profileLogLines(entry([{ field: 'accountType', oldValue: 'Triage', newValue: CLINICIAN }]))).toEqual([
      'Account type changed from Triage to Clinician by Amira Haddad',
    ]);
  });

  test('your own change reads "by you"', () => {
    const own = entry([{ field: 'firstName', oldValue: 'Sara', newValue: 'Sarah' }], {
      changedBy: ME,
      changedByName: 'Sara Ali',
      isAdminAction: false,
    });
    expect(profileLogLines(own, { viewerId: ME })).toEqual(['First name changed from Sara to Sarah by you']);
    expect(profileLogLines(own, { viewerId: ADMIN })).toEqual(['First name changed from Sara to Sarah by Sara Ali']);
  });

  test('request decisions, withdrawals and closings', () => {
    const lines = profileLogLines(
      entry([
        { field: 'accountType', oldValue: 'Triage', newValue: CLINICIAN, decision: 'approved', requestId: 'r1' },
        { field: 'doctorSpecialty', oldValue: [], newValue: [], decision: 'denied', requestedValue: ['Spine'], reviewNotes: 'Licence first' },
        { field: 'accountType', oldValue: CLINICIAN, newValue: CLINICIAN, decision: 'withdrawn', requestedValue: 'Triage' },
        { field: 'accountType', oldValue: CLINICIAN, newValue: CLINICIAN, decision: 'superseded', requestedValue: 'Triage' },
      ]),
    );
    expect(lines).toEqual([
      'Request approved by Amira Haddad: account type changed from Triage to Clinician',
      'Request declined by Amira Haddad (asked for: Spine). Licence first',
      'Request withdrawn (asked for: Triage)',
      'Open request closed because of this change (asked for: Triage)',
    ]);
  });

  test('a removed specialty reads as a removal', () => {
    const own = entry([{ field: 'doctorSpecialty', oldValue: ['Spine', 'Foot & Ankle'], newValue: ['Spine'] }], {
      changedBy: ME,
      isAdminAction: false,
    });
    expect(profileLogLines(own, { viewerId: ME })).toEqual(['Specialty Foot & Ankle removed by you']);
  });

  test('denial and re-approval', () => {
    const denial = entry([
      { field: 'authorized', oldValue: true, newValue: false },
      { field: 'careTeams', oldValue: ['p1', 'p2'], newValue: [] },
      { field: 'patientConversations', oldValue: ['t1'], newValue: [] },
      { field: 'staffConversations', oldValue: [], newValue: [] },
    ]);
    expect(profileLogLines(denial)).toEqual([
      'Account denied by Amira Haddad',
      'Taken off 2 care teams',
      'Taken out of 1 patient conversation',
    ]);
    const back = entry([
      { field: 'authorized', oldValue: false, newValue: true },
      { field: 'careTeams', oldValue: [], newValue: ['p1'], decision: 'restored' },
      { field: 'staffConversations', oldValue: [], newValue: ['s1', 's2'], decision: 'restored' },
    ]);
    expect(profileLogLines(back)).toEqual([
      'Account approved again by Amira Haddad',
      'Put back on 1 care team',
      'Put back in 2 staff conversations',
    ]);
    const late = entry([
      { field: 'authorized', oldValue: false, newValue: true },
      { field: 'memberships', oldValue: null, newValue: null, decision: 'notRestored' },
    ]);
    expect(profileLogLines(late)[1]).toBe(
      `Nothing put back: approved again more than ${DENIAL_RESTORE_DAYS} days after the denial`,
    );
  });

  test('values: dates, lists, ids and unknown authors', () => {
    expect(describeLogValue('1990-04-02T00:00:00.000Z')).toBe('1990-04-02');
    expect(describeLogValue(['English', 'Arabic'])).toBe('English, Arabic');
    expect(describeLogValue(null)).toBe('None');
    expect(profileLogLines(entry([{ field: 'missions', oldValue: ['m1'], newValue: ['m1', 'm2'] }], { changedByName: null }))).toEqual([
      'Missions changed by an admin',
    ]);
  });
});

describe('paging', () => {
  test('path, limit and parsing', () => {
    expect(profileLogPath('u1')).toBe(`/user-profile-logs/u1?limit=${PROFILE_LOG_PAGE_SIZE}`);
    expect(profileLogPath('u1', 'c/1', 5)).toBe('/user-profile-logs/u1?limit=5&cursor=c%2F1');
    expect(profileLogLimit(null)).toBe(PROFILE_LOG_PAGE_SIZE);
    expect(profileLogLimit('0')).toBe(PROFILE_LOG_PAGE_SIZE);
    expect(profileLogLimit('9999')).toBe(PROFILE_LOG_MAX_LIMIT);
    expect(profileLogLimit('7')).toBe(7);
    expect(parseLogPage({ logs: [{ id: 'a', changes: null }], pagination: {} })).toEqual({
      logs: [{ id: 'a', changes: [] } as unknown as ProfileLogEntry],
      nextCursor: null,
    });
  });

  test('an older page is added once', () => {
    const a = entry([], { id: 'a' });
    const b = entry([], { id: 'b' });
    expect(appendLogPage([a], { logs: [a, b], nextCursor: null }).map((e) => e.id)).toEqual(['a', 'b']);
  });

  test('time reads as date and minutes', () => {
    expect(formatLogTime('2026-12-20 10:05:00.000Z')).toMatch(/^2026-12-2\d \d\d:\d5$/);
    expect(formatLogTime('nonsense')).toBe('');
  });
});

describe('re-approval window', () => {
  const deniedAt = new Date('2026-12-01T12:00:00.000Z');
  test('seven days, inclusive', () => {
    expect(withinRestoreWindow(deniedAt, new Date('2026-12-08T12:00:00.000Z'))).toBe(true);
    expect(withinRestoreWindow(deniedAt, new Date('2026-12-08T12:00:00.001Z'))).toBe(false);
    expect(withinRestoreWindow(null)).toBe(false);
    expect(withinRestoreWindow('not a date')).toBe(false);
  });

  test('one short sentence for every deny confirmation', () => {
    expect(DENY_CONSEQUENCES_NOTE).toContain('7 days');
    expect(DENY_CONSEQUENCES_NOTE.split('. ').length).toBe(2);
  });
});
