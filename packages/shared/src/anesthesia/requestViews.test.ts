// packages/shared/src/anesthesia/requestViews.test.ts
// The words of a request for anesthesia (requestViews.ts): what a queue line may say, what the
// asker reads about who was told, and that nothing here proposes, counts people it did not
// count, or sorts by anything but "now" before "later".
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MISSION_ROLE_LABELS } from '../my-cases/missionRoleLabels';
import { DRAFT_LABEL } from './catalog';
import { TAKE_REFUSED_MESSAGE } from './leadRights';
import {
  REQUEST_ACTIONS,
  REQUEST_LIMITS,
  REQUEST_REASONS,
  REQUEST_TOLD_AGAIN_MINUTES,
  type AnesthesiaRequestRow,
  type RequestAbout,
} from './requests';
import {
  ASK_LATER_DOES,
  ASK_NOW_DOES,
  ASK_PICK_A_REASON,
  ASK_PICK_WHEN,
  ASK_REASON_OPTIONS,
  ASK_SAY_WHAT_OTHER,
  LATER_TELLS_NOBODY,
  LOCAL_STAFF_NO_NOTICE,
  NOBODY_COULD_BE_TOLD,
  REQUESTS_QUEUE_TITLE,
  REQUEST_IS_NOT_AN_ORDER,
  REQUEST_MOVE_LABELS,
  REQUEST_REASONS_DRAFT_LINE,
  TAKING_OPENS_THE_CHART,
  WHO_CAN_TAKE,
  ageWords,
  agoWords,
  emptyAskDraft,
  leadLabelOfMarkers,
  readAskDraft,
  requestClosedWords,
  requestEventWords,
  requestLineWords,
  requestQueueOrder,
  requestToldWords,
  requestWhenWords,
} from './requestViews';

const NOW = new Date('2027-01-02T10:30:00.000Z');
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000).toISOString();
const PATIENT = '5b0f4a52-0b3f-4c0e-9c55-0f7d2f6f2a11';

const row = (over: Partial<AnesthesiaRequestRow> = {}): AnesthesiaRequestRow => ({
  id: 'r1',
  patientId: PATIENT,
  missionId: 'm1',
  scopeKey: 'm1',
  reason: 'nerve_block',
  reasonOther: null,
  urgency: 'now',
  wantedOn: null,
  askedById: 'asker',
  askedByName: 'Made-up Surgeon',
  askedAt: minutesAgo(4),
  heldById: null,
  heldByName: null,
  heldSince: null,
  toldAgainAt: null,
  closedAt: null,
  closedById: null,
  closedByName: null,
  closeReason: null,
  caseId: null,
  recipientCount: 0,
  createdAt: minutesAgo(4),
  updatedAt: minutesAgo(4),
  ...over,
});

const about = (over: Partial<RequestAbout> = {}): RequestAbout => ({
  moves: [],
  patientInitials: 'Z.M.',
  recordNumber: '10023',
  askedByLeads: [],
  heldByLeads: [],
  canOpenChart: false,
  casePlannedOn: null,
  localStaff: false,
  ...over,
});

describe('small words', () => {
  test('how long ago, in plain units', () => {
    expect(agoWords(minutesAgo(0), NOW)).toBe('just now');
    expect(agoWords(minutesAgo(4), NOW)).toBe('4 min ago');
    expect(agoWords(minutesAgo(59), NOW)).toBe('59 min ago');
    expect(agoWords(minutesAgo(60), NOW)).toBe('1 h ago');
    expect(agoWords(minutesAgo(47 * 60), NOW)).toBe('47 h ago');
    expect(agoWords(minutesAgo(48 * 60), NOW)).toBe('2 days ago');
    expect(agoWords(null, NOW)).toBe('');
    expect(agoWords('not a time', NOW)).toBe('');
    // A clock that is a little behind never reads as the future.
    expect(ageWords(new Date(NOW.getTime() + 30_000).toISOString(), NOW)).toBe('0 min');
  });

  test('now, later, and later with its day', () => {
    expect(requestWhenWords(row())).toBe('Now');
    expect(requestWhenWords(row({ urgency: 'later' }))).toBe('Later');
    expect(requestWhenWords(row({ urgency: 'later', wantedOn: '2027-01-04' }))).toBe('Later, Mon 4 Jan');
  });

  test("a lead's label comes from the labels file, and only for a lead's marker", () => {
    expect(leadLabelOfMarkers(['anesthesia_lead'])).toBe(MISSION_ROLE_LABELS.anesthesia_lead.label);
    expect(leadLabelOfMarkers(['surgical_lead', 'anesthesia_lead'])).toBe(
      `${MISSION_ROLE_LABELS.anesthesia_lead.label} · ${MISSION_ROLE_LABELS.surgical_lead.label}`,
    );
    expect(leadLabelOfMarkers(['planner'])).toBeNull();
    expect(leadLabelOfMarkers(['a_marker_added_later'])).toBeNull();
    expect(leadLabelOfMarkers([])).toBeNull();
    expect(leadLabelOfMarkers(null)).toBeNull();
  });
});

describe('who was told', () => {
  test('the number the server counted, and nothing about who they were', () => {
    expect(requestToldWords(row({ recipientCount: 1 }), about())).toBe('1 person was told.');
    expect(requestToldWords(row({ recipientCount: 3 }), about())).toBe('3 people were told.');
    for (const n of [1, 3]) {
      const said = requestToldWords(row({ recipientCount: n }), about());
      expect(said).not.toMatch(/staff|anesthe|lead|admin/i);
    }
  });

  test('nobody to tell: said plainly, with what to do instead', () => {
    expect(requestToldWords(row({ recipientCount: 0 }), about())).toBe(NOBODY_COULD_BE_TOLD);
    expect(NOBODY_COULD_BE_TOLD).toContain('Nobody could be told');
    expect(NOBODY_COULD_BE_TOLD).toContain('in person');
  });

  test('later sends no notice, and a list with local staff sends none either', () => {
    expect(requestToldWords(row({ urgency: 'later', recipientCount: 0 }), about())).toBe(LATER_TELLS_NOBODY);
    expect(requestToldWords(row({ recipientCount: 0 }), about({ localStaff: true }))).toBe(LOCAL_STAFF_NO_NOTICE);
    expect(LOCAL_STAFF_NO_NOTICE).toContain('local staff');
  });

  test('passed up once: said once, with that nothing more is sent', () => {
    const said = requestToldWords(row({ recipientCount: 2, toldAgainAt: minutesAgo(1) }), about());
    expect(said.startsWith('2 people were told. ')).toBe(true);
    expect(said).toContain(`Still not taken after ${REQUEST_TOLD_AGAIN_MINUTES} minutes`);
    expect(said).toContain('passed up once');
    // It does not say anyone was reached: a mission may have nobody to pass it to.
    expect(said).toContain('where the mission has them');
    expect(said).toContain('Nothing more is sent.');
    expect(requestToldWords(row({ recipientCount: 0, toldAgainAt: minutesAgo(1) }), about()).startsWith(NOBODY_COULD_BE_TOLD)).toBe(true);
  });
});

describe('a line of the queue', () => {
  test('says initials, record number, the reason, when, who asked and how long ago', () => {
    const line = requestLineWords(row(), about({ askedByLeads: ['surgical_lead'] }), NOW);
    expect(line).toEqual({
      initials: 'Z.M.',
      recordNumber: '#10023',
      reason: 'Nerve block',
      when: 'Now',
      askedBy: 'Asked by Made-up Surgeon',
      askedByLead: MISSION_ROLE_LABELS.surgical_lead.label,
      asked: '4 min ago',
      takenBy: null,
      takenByLead: null,
      taken: null,
      notTaken: null,
      casePlanned: null,
    });
  });

  test('has no part that could carry a name, a diagnosis or a note of the patient', () => {
    const line = requestLineWords(row(), about(), NOW);
    expect(Object.keys(line).sort()).toEqual(
      ['asked', 'askedBy', 'askedByLead', 'casePlanned', 'initials', 'notTaken', 'reason', 'recordNumber', 'taken', 'takenBy', 'takenByLead', 'when'].sort(),
    );
  });

  test('what was typed under Other shows as typed, at most 80 characters', () => {
    const typed = '<b>bold</b> '.repeat(10);
    const line = requestLineWords(row({ reason: 'other', reasonOther: typed }), about(), NOW);
    expect(REQUEST_LIMITS.reasonOtherMax).toBe(80);
    expect(line.reason.length).toBeLessThanOrEqual(80);
    // Text stays text: the words do not turn it into anything else.
    expect(line.reason.startsWith('<b>bold</b>')).toBe(true);
  });

  test('taken: who holds it, with a lead\'s label, and since when', () => {
    const line = requestLineWords(
      row({ heldById: 'h', heldByName: 'Made-up Holder', heldSince: minutesAgo(2), recipientCount: 2 }),
      about({ heldByLeads: ['anesthesia_lead'] }),
      NOW,
    );
    expect(line.takenBy).toBe('Taken by Made-up Holder');
    expect(line.takenByLead).toBe(MISSION_ROLE_LABELS.anesthesia_lead.label);
    expect(line.taken).toBe('2 min ago');
    expect(line.notTaken).toBeNull();
  });

  test('"not taken" with its age: only a "now" request that was passed up and nobody holds', () => {
    const passedUp = row({ askedAt: minutesAgo(14), toldAgainAt: minutesAgo(4) });
    expect(requestLineWords(passedUp, about(), NOW).notTaken).toBe('Not taken, 14 min');
    expect(requestLineWords(row({ askedAt: minutesAgo(14) }), about(), NOW).notTaken).toBeNull();
    expect(requestLineWords({ ...passedUp, heldById: 'h', heldByName: 'Made-up Holder', heldSince: minutesAgo(1) }, about(), NOW).notTaken).toBeNull();
    expect(requestLineWords(row({ urgency: 'later', askedAt: minutesAgo(600) }), about(), NOW).notTaken).toBeNull();
  });

  test('a planned operation for the patient is said with its day', () => {
    expect(requestLineWords(row(), about({ casePlannedOn: '2027-01-07' }), NOW).casePlanned).toBe('A case is planned for Thu 7 Jan.');
  });

  test('the order: open only, now before later, the one asked first on top', () => {
    const rows = [
      row({ id: 'later-old', urgency: 'later', askedAt: minutesAgo(600) }),
      row({ id: 'now-new', askedAt: minutesAgo(1) }),
      row({ id: 'closed', askedAt: minutesAgo(700), closedAt: minutesAgo(10), closeReason: 'withdrawn' }),
      row({ id: 'now-old', askedAt: minutesAgo(30) }),
      row({ id: 'later-new', urgency: 'later', askedAt: minutesAgo(5) }),
    ];
    expect(requestQueueOrder(rows).map((r) => r.id)).toEqual(['now-old', 'now-new', 'later-old', 'later-new']);
    // A request that was passed up keeps its place: age moves nothing.
    const withPassedUp = [row({ id: 'a', askedAt: minutesAgo(3) }), row({ id: 'b', askedAt: minutesAgo(2), toldAgainAt: minutesAgo(1) })];
    expect(requestQueueOrder(withPassedUp).map((r) => r.id)).toEqual(['a', 'b']);
  });
});

describe('history and closing', () => {
  test('each kind of line reads as what happened', () => {
    expect(requestEventWords({ what: 'asked', byName: 'A', toName: null })).toBe('Asked by A');
    expect(requestEventWords({ what: 'told', byName: null, toName: null })).toBe('A notice was sent');
    expect(requestEventWords({ what: 'told_again', byName: null, toName: null })).toBe('Still not taken: passed up once');
    expect(requestEventWords({ what: 'taken', byName: 'B', toName: null })).toBe('Taken by B');
    expect(requestEventWords({ what: 'given_back', byName: 'B', toName: null })).toBe('Given back by B');
    expect(requestEventWords({ what: 'given_to', byName: 'L', toName: 'C' })).toBe('Given to C by L');
    expect(requestEventWords({ what: 'withdrawn', byName: 'A', toName: null })).toBe('Withdrawn by A');
    expect(requestEventWords({ what: 'closed', byName: null, toName: null })).toBe('Closed');
    expect(requestEventWords({ what: 'closed', byName: 'B', toName: null })).toBe('Closed by B');
  });

  test('how a closed request ended', () => {
    expect(requestClosedWords({ closeReason: 'case_made', closedByName: 'B' })).toBe('Closed: a case was made for the patient.');
    expect(requestClosedWords({ closeReason: 'withdrawn', closedByName: 'A' })).toBe('Withdrawn by A.');
    expect(requestClosedWords({ closeReason: 'done', closedByName: 'B' })).toBe('Closed as done by B.');
    expect(requestClosedWords({ closeReason: 'done', closedByName: null })).toBe('Closed as done.');
  });
});

describe('the form', () => {
  test('starts with nothing picked', () => {
    expect(emptyAskDraft()).toEqual({ reason: '', reasonOther: '', urgency: '', wantedOn: '' });
  });

  test('lists the draft reasons in their order, and says the list is a draft', () => {
    expect(ASK_REASON_OPTIONS.map((o) => o.value)).toEqual([...REQUEST_REASONS]);
    expect(REQUEST_REASONS_DRAFT_LINE).toBe(DRAFT_LABEL);
    expect(REQUEST_REASONS_DRAFT_LINE).toBe('Draft, not yet checked by a clinician');
  });

  test('says what is missing in its own words', () => {
    expect(readAskDraft(emptyAskDraft(), PATIENT)).toEqual({ ok: false, errors: [ASK_PICK_A_REASON, ASK_PICK_WHEN] });
    expect(readAskDraft({ reason: 'other', reasonOther: '  ', urgency: 'now', wantedOn: '' }, PATIENT)).toEqual({ ok: false, errors: [ASK_SAY_WHAT_OTHER] });
    expect(readAskDraft({ reason: 'other', reasonOther: 'x'.repeat(81), urgency: 'now', wantedOn: '' }, PATIENT).ok).toBe(false);
  });

  test('becomes the body the route takes', () => {
    expect(readAskDraft({ reason: 'nerve_block', reasonOther: 'left over', urgency: 'now', wantedOn: '2027-01-04' }, PATIENT)).toEqual({
      ok: true,
      value: { patientId: PATIENT, reason: 'nerve_block', reasonOther: null, urgency: 'now', wantedOn: null },
    });
    expect(readAskDraft({ reason: 'other', reasonOther: ' a made-up reason ', urgency: 'later', wantedOn: '2027-01-04' }, PATIENT)).toEqual({
      ok: true,
      value: { patientId: PATIENT, reason: 'other', reasonOther: 'a made-up reason', urgency: 'later', wantedOn: '2027-01-04' },
    });
    expect(readAskDraft({ reason: 'line', reasonOther: '', urgency: 'later', wantedOn: '' }, PATIENT)).toEqual({
      ok: true,
      value: { patientId: PATIENT, reason: 'line', reasonOther: null, urgency: 'later', wantedOn: null },
    });
  });
});

describe('what the words never do', () => {
  const SENTENCES = [
    REQUEST_IS_NOT_AN_ORDER,
    WHO_CAN_TAKE,
    TAKING_OPENS_THE_CHART,
    LOCAL_STAFF_NO_NOTICE,
    ASK_NOW_DOES,
    ASK_LATER_DOES,
    NOBODY_COULD_BE_TOLD,
    LATER_TELLS_NOBODY,
    ...Object.values(REQUEST_MOVE_LABELS),
  ];

  test('every move has a button', () => {
    expect(Object.keys(REQUEST_MOVE_LABELS).sort()).toEqual([...REQUEST_ACTIONS].sort());
    expect(REQUEST_MOVE_LABELS.take).toBe("I'll take it");
    expect(REQUESTS_QUEUE_TITLE).toBe('Asked for, no case yet');
  });

  test('a request is not an order, and no sentence names a drug, a dose or a number to act on', () => {
    expect(REQUEST_IS_NOT_AN_ORDER).toContain('not an order');
    for (const sentence of SENTENCES) {
      expect(sentence).not.toMatch(/\b(mg|ml|mcg|µg|units?\/|per kg)\b/i);
      expect(sentence).not.toMatch(/\b(should|recommend|suggest|urgent|emergency|stat)\b/i);
    }
  });

  test('who can take one is the rule the server holds, and calls a lead neither a type nor a kind of account', () => {
    for (const part of ['clinician', MISSION_ROLE_LABELS.anesthesia_lead.label.toLowerCase(), 'admin', 'Anesthesia specialty']) {
      expect(WHO_CAN_TAKE).toContain(part);
    }
    expect(TAKE_REFUSED_MESSAGE).toContain('clinician');
    for (const sentence of SENTENCES) expect(sentence).not.toMatch(/user type|account type|kind of account/i);
  });

  test('taking opens the chart; a request does not', () => {
    expect(TAKING_OPENS_THE_CHART.startsWith('A request opens no chart.')).toBe(true);
    expect(TAKING_OPENS_THE_CHART).toContain('given back');
  });

  test('now is told once and once more, never a third time; later tells nobody', () => {
    expect(ASK_NOW_DOES).toContain('told once');
    expect(ASK_NOW_DOES).toContain('once more');
    expect(ASK_NOW_DOES).toContain('Nothing is sent after that.');
    expect(ASK_LATER_DOES).toContain('nobody gets a notice');
  });

  test('the file holds no word for colour, sound or blinking outside its header', () => {
    const source = readFileSync(join(import.meta.dir, 'requestViews.ts'), 'utf8');
    const code = source
      .split('\n')
      .filter((line) => !line.trim().startsWith('//') && !line.trim().startsWith('*') && !line.trim().startsWith('/*'))
      .join('\n');
    expect(code).not.toMatch(/\b(red|amber|blink|flash|sound|beep|alarm|vibrat)/i);
  });
});
