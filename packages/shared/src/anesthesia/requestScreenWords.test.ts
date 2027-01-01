// packages/shared/src/anesthesia/requestScreenWords.test.ts
// The words that stand around a request on a screen (the end of requestViews.ts). They were the
// web's own until the phone got the same screens; this file holds each one as the web had it,
// so moving them here changed no word, and a later change is made on purpose for both apps.
import { describe, expect, test } from 'bun:test';
import { REQUEST_ACTIONS, REQUEST_LIMITS, type AnesthesiaRequestRow } from './requests';
import {
  ASK_CANCEL,
  ASK_DAY_LABEL,
  ASK_NOT_SENT,
  ASK_OTHER_HINT,
  ASK_OTHER_LABEL,
  ASK_REASON_LABEL,
  ASK_REASON_PLACEHOLDER,
  ASK_SENDING,
  ASK_WHEN_LABEL,
  ASK_WHEN_OPTIONS,
  EARLIER_REQUESTS,
  GIVE_BUTTON,
  GIVE_TO_HINT,
  GIVE_TO_LOADING,
  GIVE_TO_NOT_LOADED,
  GIVE_TO_TITLE,
  LOAD_REQUESTS_FAILED,
  NO_OPEN_REQUEST,
  REQUESTS_LOADING,
  REQUEST_HISTORY_HIDE,
  REQUEST_HISTORY_SHOW,
  REQUEST_KEEP_IT,
  REQUEST_MOVE_CONFIRMS,
  REQUEST_NOT_CHANGED,
  REQUEST_NOT_GIVEN,
  earlierRequestLine,
  requestClosedWords,
  requestEventLine,
  requestEventWords,
  requestWhenWords,
} from './requestViews';

const row = (over: Partial<AnesthesiaRequestRow> = {}): AnesthesiaRequestRow => ({
  id: 'request-1',
  patientId: 'patient-1',
  missionId: 'mission-1',
  scopeKey: 'mission-1',
  reason: 'nerve_block',
  reasonOther: null,
  urgency: 'now',
  wantedOn: null,
  askedById: 'user-1',
  askedByName: 'Made-up Surgeon',
  askedAt: '2026-06-01T08:00:00.000Z',
  heldById: null,
  heldByName: null,
  heldSince: null,
  toldAgainAt: null,
  closedAt: '2026-06-01T09:00:00.000Z',
  closedById: 'user-1',
  closedByName: 'Made-up Surgeon',
  closeReason: 'withdrawn',
  caseId: null,
  recipientCount: 0,
  createdAt: '2026-06-01T08:00:00.000Z',
  updatedAt: '2026-06-01T09:00:00.000Z',
  ...over,
});

describe('the words around a request, as the web had them', () => {
  test('the card', () => {
    expect(REQUESTS_LOADING).toBe('Loading…');
    expect(LOAD_REQUESTS_FAILED).toBe('The requests for anesthesia could not be loaded.');
    expect(NO_OPEN_REQUEST).toBe('No request is open.');
    expect(REQUEST_HISTORY_SHOW).toBe('Show what happened');
    expect(REQUEST_HISTORY_HIDE).toBe('Hide what happened');
    expect(EARLIER_REQUESTS).toBe('Earlier requests');
  });

  test('the asking form', () => {
    expect(ASK_REASON_LABEL).toBe('What is it for?');
    expect(ASK_REASON_PLACEHOLDER).toBe('Pick a reason');
    expect(ASK_OTHER_LABEL).toBe('In a few words');
    expect(ASK_OTHER_HINT).toBe('At most 80 characters. Everyone who sees the Theatre list reads this line.');
    expect(ASK_OTHER_HINT).toContain(String(REQUEST_LIMITS.reasonOtherMax));
    expect(ASK_WHEN_LABEL).toBe('When?');
    expect(ASK_DAY_LABEL).toBe('On which day? (optional)');
    expect(ASK_SENDING).toBe('Sending…');
    expect(ASK_CANCEL).toBe('Cancel');
    expect(ASK_NOT_SENT).toBe('The request could not be sent.');
  });

  test('now comes before later, and the list picks neither', () => {
    expect(ASK_WHEN_OPTIONS).toEqual([
      { value: 'now', label: 'Now' },
      { value: 'later', label: 'Later' },
    ]);
    for (const option of ASK_WHEN_OPTIONS) expect(Object.keys(option).sort()).toEqual(['label', 'value']);
  });

  test('only the two moves that end a request ask first', () => {
    expect(Object.keys(REQUEST_MOVE_CONFIRMS).sort()).toEqual(['close', 'withdraw']);
    for (const action of REQUEST_ACTIONS) {
      if (action !== 'close' && action !== 'withdraw') expect(REQUEST_MOVE_CONFIRMS[action]).toBeUndefined();
    }
    expect(REQUEST_MOVE_CONFIRMS.withdraw).toEqual({
      title: 'Withdraw this request?',
      description:
        "The request closes. Whoever took it is told and stays on the patient's care team until they leave it. A new request can be made afterwards.",
    });
    expect(REQUEST_MOVE_CONFIRMS.close).toEqual({
      title: 'Close this request as done?',
      description: 'The request closes and the person who asked is told. A new request can be made afterwards.',
    });
    expect(REQUEST_KEEP_IT).toBe('Keep it');
    expect(REQUEST_NOT_CHANGED).toBe('The request could not be changed.');
  });

  test('"Give it to"', () => {
    expect(GIVE_TO_TITLE).toBe('Give this request to');
    expect(GIVE_TO_HINT).toBe("The people who could take it. The person you pick joins the patient's care team and is told; they can give it back.");
    expect(GIVE_TO_LOADING).toBe('Loading who could take it…');
    expect(GIVE_BUTTON).toBe('Give it');
    expect(GIVE_TO_NOT_LOADED).toBe('The list could not be loaded.');
    expect(REQUEST_NOT_GIVEN).toBe('The request could not be given.');
  });
});

describe('the two lines a screen writes with its own time', () => {
  test('a line of the history is the time, a colon and the event', () => {
    const event = { what: 'taken' as const, byName: 'Made-up Anesthetist', toName: null };
    expect(requestEventLine(event, 'Mon 1 Jun 08:04')).toBe(`Mon 1 Jun 08:04: ${requestEventWords(event)}`);
  });

  test('an earlier request: the reason, when, who asked and when, then how it ended', () => {
    const closed = row();
    expect(earlierRequestLine(closed, 'Mon 1 Jun 08:00')).toBe(
      `Nerve block · ${requestWhenWords(closed)} · asked by Made-up Surgeon, Mon 1 Jun 08:00. ${requestClosedWords(closed)}`,
    );
  });

  test('a long reason of one’s own is cut at the limit; nothing else is', () => {
    const long = 'x'.repeat(REQUEST_LIMITS.reasonOtherMax + 20);
    const line = earlierRequestLine(row({ reason: 'other', reasonOther: long }), 'a time');
    expect(line.startsWith(`${'x'.repeat(REQUEST_LIMITS.reasonOtherMax)} · `)).toBe(true);
  });
});
