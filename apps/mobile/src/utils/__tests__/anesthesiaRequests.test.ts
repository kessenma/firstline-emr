// Requests for anesthesia on the phone, the pure part (utils/anesthesia/requests.ts). Held here:
// - a synced row reads as the shared row, with times every engine parses;
// - the list is the phone's own rows, so it is there without any answer from the server;
// - what a person may do with a request is the server's list and nothing else: without a
//   connection there is one "needs a connection" button even when an older answer listed moves,
//   and a row that changed after the answer has no moves until the server is asked again;
// - the queue's order and a line's words are the shared ones;
// - who was told is not guessed where only the server knows the list's kind;
// - the phone's own sentences name no right, no dose and no kind of account.
// Made-up people only.
import {
  ASK_BUTTON,
  LATER_TELLS_NOBODY,
  LOCAL_STAFF_NO_NOTICE,
  REQUESTS_QUEUE_TITLE,
  requestLineWords,
  requestToldWords,
} from '@firstline/shared/anesthesia';
import { MISSION_ROLE_LABELS } from '@firstline/shared/my-cases';
import {
  MISSION,
  NOW,
  PATIENT_A,
  PATIENT_B,
  REQUEST_CLOSED,
  REQUEST_LATER,
  REQUEST_NOW,
  TAKER,
  aboutOf,
  answerOf,
  minutesAgo,
  sentRow,
  syncedRow,
} from '../../testing/anesthesiaRequestRows';
import {
  ASK_NEEDS_CONNECTION,
  OPEN_REQUEST_COUNTS_SQL,
  OPEN_THE_THEATRE_LIST,
  REQUESTS_OF_PATIENT_SQL,
  REQUESTS_OF_SCOPE_SQL,
  REQUEST_NEEDS_CONNECTION,
  REQUEST_NEEDS_CONNECTION_LINE,
  REQUEST_NOT_SENT_NO_CONNECTION,
  SHOWN_FROM_THIS_PHONE,
  initialsByPatient,
  keepNewer,
  lineWordsOnPhone,
  patientRequestsOnPhone,
  queueOnPhone,
  queueTitle,
  requestButtons,
  requestFromSyncRow,
  requestScopeKey,
  requestsFromSyncRows,
  requestsLinkLabel,
  requestsOnPhone,
  syncedSignature,
  toldWordsOnPhone,
} from '../anesthesia/requests';

const READY = { phase: 'ready' } as const;
const NO_CONNECTION = { phase: 'no_connection' } as const;

describe('a synced row', () => {
  it('reads as the shared row, with times an engine parses', () => {
    const row = requestFromSyncRow(syncedRow({ heldById: TAKER, heldByName: 'Made-up Anesthetist', heldSince: minutesAgo(2) }));
    expect(row).toEqual(sentRow({ heldById: TAKER, heldByName: 'Made-up Anesthetist', heldSince: minutesAgo(2) }));
    expect(Number.isFinite(Date.parse(row!.askedAt))).toBe(true);
    expect(row!.askedAt).toContain('T');
  });

  it('without its id, its patient or its asking time is no request', () => {
    expect(requestFromSyncRow({ ...syncedRow(), id: null })).toBeNull();
    expect(requestFromSyncRow({ ...syncedRow(), patient_id: '' })).toBeNull();
    expect(requestFromSyncRow({ ...syncedRow(), asked_at: null })).toBeNull();
    expect(requestFromSyncRow(null)).toBeNull();
    expect(requestsFromSyncRows([syncedRow(), { id: 'x' }])).toHaveLength(1);
  });

  it('claims no notice for a word it does not know, and counts as text or number', () => {
    expect(requestFromSyncRow({ ...syncedRow(), urgency: 'soon' })!.urgency).toBe('later');
    expect(requestFromSyncRow({ ...syncedRow(), recipient_count: '3' })!.recipientCount).toBe(3);
    expect(requestFromSyncRow({ ...syncedRow(), recipient_count: null })!.recipientCount).toBe(0);
    expect(requestFromSyncRow({ ...syncedRow(), scope_key: null, mission_id: null })!.scopeKey).toBe('org');
  });

  it('is read by list, by patient, and counted while open, with no DELETE and no write', () => {
    expect(REQUESTS_OF_SCOPE_SQL).toBe('SELECT * FROM anesthesia_requests WHERE scope_key = ?');
    expect(REQUESTS_OF_PATIENT_SQL).toBe('SELECT * FROM anesthesia_requests WHERE patient_id = ?');
    expect(OPEN_REQUEST_COUNTS_SQL).toBe('SELECT scope_key, COUNT(*) AS n FROM anesthesia_requests WHERE closed_at IS NULL GROUP BY scope_key');
    for (const sql of [REQUESTS_OF_SCOPE_SQL, REQUESTS_OF_PATIENT_SQL, OPEN_REQUEST_COUNTS_SQL]) expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i);
    expect(requestScopeKey(null)).toBe('org');
    expect(requestScopeKey(MISSION)).toBe(MISSION);
  });
});

describe('the list on the phone', () => {
  const held = requestsFromSyncRows([syncedRow(), syncedRow({ id: REQUEST_LATER, patientId: PATIENT_B, urgency: 'later', askedAt: minutesAgo(90), updatedAt: minutesAgo(90) })]);

  it('is the phone’s own rows when the server has said nothing: both are there, neither has moves', () => {
    const items = requestsOnPhone(held, null);
    expect(items.map((i) => i.row.id).sort()).toEqual([REQUEST_NOW, REQUEST_LATER].sort());
    expect(items.every((i) => i.about === null)).toBe(true);
  });

  it('takes the server’s word on a row it answered about', () => {
    const items = requestsOnPhone(held, answerOf([{ row: sentRow(), about: aboutOf(['take']) }]));
    expect(items.find((i) => i.row.id === REQUEST_NOW)!.about!.moves).toEqual(['take']);
    // The other row was not in the answer: nothing is known of it.
    expect(items.find((i) => i.row.id === REQUEST_LATER)!.about).toBeNull();
  });

  it('a row that changed after the answer has no moves: the older answer is not about it', () => {
    // Someone else took it a minute ago, and sync brought the change before the server was asked again.
    const taken = requestsFromSyncRows([syncedRow({ heldById: TAKER, heldByName: 'Made-up Anesthetist', heldSince: minutesAgo(1), updatedAt: minutesAgo(1) })]);
    const items = requestsOnPhone(taken, answerOf([{ row: sentRow(), about: aboutOf(['take']) }]));
    expect(items).toHaveLength(1);
    expect(items[0].row.heldByName).toBe('Made-up Anesthetist');
    expect(items[0].about).toBeNull();
    expect(requestButtons(items[0], READY)).toEqual({ kind: 'waiting' });
  });

  it('shows the server’s newer version of a row, and a row sync has not brought yet', () => {
    const newer = sentRow({ heldById: TAKER, heldByName: 'Made-up Anesthetist', heldSince: minutesAgo(1), updatedAt: minutesAgo(1) });
    const fresh = sentRow({ id: REQUEST_CLOSED, patientId: PATIENT_B, askedAt: minutesAgo(1), updatedAt: minutesAgo(1) });
    const items = requestsOnPhone(held, answerOf([
      { row: newer, about: aboutOf(['give_back']) },
      { row: fresh, about: aboutOf([]) },
    ]));
    expect(items.find((i) => i.row.id === REQUEST_NOW)!.row.heldByName).toBe('Made-up Anesthetist');
    expect(items.find((i) => i.row.id === REQUEST_NOW)!.about!.moves).toEqual(['give_back']);
    expect(items.some((i) => i.row.id === REQUEST_CLOSED)).toBe(true);
  });

  it('an older read of the list does not undo the server’s answer to a move', () => {
    const taken = sentRow({ heldById: TAKER, heldByName: 'Made-up Anesthetist', heldSince: minutesAgo(0), updatedAt: minutesAgo(0) });
    const afterMove = answerOf([{ row: taken, about: aboutOf(['give_back']) }]);
    const olderRead = answerOf([{ row: sentRow(), about: aboutOf(['take']) }], { mayAsk: false });
    const kept = keepNewer(afterMove, olderRead);
    expect(kept.requests).toEqual([taken]);
    expect(kept.about[REQUEST_NOW].moves).toEqual(['give_back']);
    expect(kept.mayAsk).toBe(false);
    // A read that is as new or newer stands as it came; so does the first one.
    const newerRead = answerOf([{ row: sentRow({ updatedAt: minutesAgo(0), closedAt: minutesAgo(0), closeReason: 'done' }), about: aboutOf([]) }]);
    expect(keepNewer(afterMove, newerRead)).toEqual(newerRead);
    expect(keepNewer(null, olderRead)).toBe(olderRead);
    // A request the server no longer lists is gone.
    expect(keepNewer(afterMove, answerOf([])).requests).toEqual([]);
  });

  it('asks the server again when a synced row changes: its signature moves', () => {
    const before = syncedSignature(held);
    expect(syncedSignature([...held].reverse())).toBe(before);
    const changed = requestsFromSyncRows([syncedRow({ updatedAt: minutesAgo(1) }), syncedRow({ id: REQUEST_LATER, urgency: 'later', updatedAt: minutesAgo(90) })]);
    expect(syncedSignature(changed)).not.toBe(before);
  });
});

describe('the buttons of a request', () => {
  const item = { row: sentRow(), about: aboutOf(['take', 'withdraw']) };

  it('are the moves the server listed, in its order, and only those', () => {
    expect(requestButtons(item, READY)).toEqual({ kind: 'listed', moves: ['take', 'withdraw'] });
    expect(requestButtons({ row: sentRow(), about: aboutOf([]) }, READY)).toEqual({ kind: 'listed', moves: [] });
  });

  it('without a connection: one "needs a connection" button, even when an answer listed moves', () => {
    expect(requestButtons(item, NO_CONNECTION)).toEqual({ kind: 'needs_connection' });
    expect(requestButtons({ row: sentRow(), about: null }, NO_CONNECTION)).toEqual({ kind: 'needs_connection' });
  });

  it('before the server has answered for a row: no move, nothing to press', () => {
    expect(requestButtons({ row: sentRow(), about: null }, { phase: 'loading' })).toEqual({ kind: 'waiting' });
    expect(requestButtons({ row: sentRow(), about: null }, READY)).toEqual({ kind: 'waiting' });
  });

  it('after a refusal by the server: none', () => {
    expect(requestButtons(item, { phase: 'refused', message: 'Not Found' })).toEqual({ kind: 'none' });
  });
});

describe('the queue and the chart’s sheet', () => {
  const now = { row: sentRow(), about: null };
  const older = { row: sentRow({ id: REQUEST_LATER, patientId: PATIENT_B, askedAt: minutesAgo(30) }), about: null };
  const later = { row: sentRow({ id: '99999999-9999-4999-8999-999999999999', urgency: 'later', askedAt: minutesAgo(600) }), about: null };
  const closed = { row: sentRow({ id: REQUEST_CLOSED, closedAt: minutesAgo(50), closeReason: 'withdrawn', closedByName: 'Made-up Surgeon', askedAt: minutesAgo(70) }), about: null };

  it('the queue holds open requests only, "now" before "later", the one asked first on top', () => {
    expect(queueOnPhone([later, now, closed, older]).map((i) => i.row.id)).toEqual([older.row.id, now.row.id, later.row.id]);
  });

  it('a patient’s sheet has the open one and the closed ones, newest first', () => {
    const evenOlder = { row: sentRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', closedAt: minutesAgo(200), closeReason: 'done', askedAt: minutesAgo(300) }), about: null };
    const out = patientRequestsOnPhone([evenOlder, closed, now]);
    expect(out.open!.row.id).toBe(REQUEST_NOW);
    expect(out.closed.map((i) => i.row.id)).toEqual([REQUEST_CLOSED, evenOlder.row.id]);
    expect(patientRequestsOnPhone([closed]).open).toBeNull();
  });

  it('a line’s words are the shared ones once the server has answered', () => {
    const about = aboutOf(['take'], { askedByLeads: ['anesthesia_lead'], casePlannedOn: '2026-06-04' });
    const item = { row: sentRow(), about };
    expect(lineWordsOnPhone(item, NOW, new Map([[PATIENT_A, 'X.X.']]))).toEqual(requestLineWords(item.row, about, NOW));
    expect(lineWordsOnPhone(item, NOW).askedByLead).toBe(MISSION_ROLE_LABELS.anesthesia_lead.label);
  });

  it('before that, the initials come from the phone’s own patient list; no record number, no label', () => {
    const initials = initialsByPatient([{ id: PATIENT_A, first_name: 'Zed', last_name: 'Madeup' }, { id: null }]);
    const words = lineWordsOnPhone(now, NOW, initials);
    expect(words.initials).toBe('Z.M.');
    expect(words.recordNumber).toBeNull();
    expect(words.askedByLead).toBeNull();
    expect(words.askedBy).toBe('Asked by Made-up Surgeon');
    expect(words.asked).toBe('4 min ago');
    // A patient the phone's list does not hold has no initials here.
    expect(lineWordsOnPhone(older, NOW, initials).initials).toBe('');
  });
});

describe('who was told', () => {
  it('is the shared sentence with the server’s answer', () => {
    const local = { row: sentRow({ recipientCount: 0 }), about: aboutOf([], { localStaff: true }) };
    expect(toldWordsOnPhone(local)).toBe(LOCAL_STAFF_NO_NOTICE);
    const told = { row: sentRow(), about: aboutOf([]) };
    expect(toldWordsOnPhone(told)).toBe(requestToldWords(told.row, told.about));
    expect(toldWordsOnPhone(told)).toBe('2 people were told.');
  });

  it('is not guessed for a "now" request that told nobody, while only the server knows the list’s kind', () => {
    expect(toldWordsOnPhone({ row: sentRow({ recipientCount: 0 }), about: null })).toBeNull();
  });

  it('is said from the row where the row is enough', () => {
    expect(toldWordsOnPhone({ row: sentRow(), about: null })).toBe('2 people were told.');
    expect(toldWordsOnPhone({ row: sentRow({ urgency: 'later', recipientCount: 0 }), about: null })).toBe(LATER_TELLS_NOBODY);
  });
});

describe('the phone’s own sentences', () => {
  const SENTENCES = [
    REQUEST_NEEDS_CONNECTION,
    REQUEST_NEEDS_CONNECTION_LINE,
    ASK_NEEDS_CONNECTION,
    REQUEST_NOT_SENT_NO_CONNECTION,
    SHOWN_FROM_THIS_PHONE,
    OPEN_THE_THEATRE_LIST,
  ];

  it('say that a connection is needed and that nothing is kept to send later', () => {
    expect(REQUEST_NEEDS_CONNECTION).toBe('Needs a connection');
    expect(ASK_NEEDS_CONNECTION).toBe(`${ASK_BUTTON}: needs a connection`);
    expect(REQUEST_NEEDS_CONNECTION_LINE).toContain('with a connection only');
    expect(REQUEST_NEEDS_CONNECTION_LINE).toContain('Nothing is kept to send later');
    expect(REQUEST_NOT_SENT_NO_CONNECTION).toContain('Nothing was sent');
  });

  it('name no right, no kind of account, no dose and nothing to act on', () => {
    for (const sentence of SENTENCES) {
      expect(sentence).not.toMatch(/licensed|verified|certified|qualified to/i);
      expect(sentence).not.toMatch(/user type|account type|kind of account/i);
      expect(sentence).not.toMatch(/\b(mg|ml|mcg|µg|units?\/|per kg)\b/i);
      expect(sentence).not.toMatch(/\b(should|recommend|suggest|urgent|emergency|stat)\b/i);
      expect(sentence).not.toMatch(/\d/);
    }
  });

  it('the queue’s title and the way to it from My cases use the shared title', () => {
    expect(queueTitle(2)).toBe(`${REQUESTS_QUEUE_TITLE} (2)`);
    expect(requestsLinkLabel(1, null)).toBe(`${REQUESTS_QUEUE_TITLE} (1): Open the Theatre list`);
    expect(requestsLinkLabel(3, 'Made-up Mission')).toBe(`${REQUESTS_QUEUE_TITLE} (3), Made-up Mission: Open the Theatre list`);
  });
});
