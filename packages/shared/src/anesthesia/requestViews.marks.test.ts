// packages/shared/src/anesthesia/requestViews.marks.test.ts
// The words of a request for a reader of another language (the end of requestViews.ts).
// Held here:
// - every fixed text of the file is marked once for the list of texts, a word of a list with
//   the request's context and a sentence without, and no mark is left without its text;
// - English is what it was: a constant comes back as it is, and a function that is given no
//   reader writes English whatever language the screen reads in (the web reads them so);
// - a reader gets the marked texts in their language, with a person's name, a record number
//   and the day inside them as they came;
// - what is never looked up, even when the reader's catalog holds that very text: what a
//   person typed under Other, a name, a record number, a sentence the server sent.
// The "translations" here are made up: the English between two marks.
import { afterEach, describe, expect, test } from 'bun:test';
import { createI18n, messageKey, pluralMessage, setActiveI18n, stripIsolates, type Catalog } from '../i18n';
import { DRAFT_LABEL } from './catalog';
import { TAKE_REFUSED_MESSAGE } from './leadRights';
import { RECORD_ENGLISH, RECORD_WORD_CONTEXT } from './reader';
import { REQUEST_REASON_LABELS, type AnesthesiaRequestRow, type RequestAbout } from './requests';
import * as views from './requestViews';
import {
  ASK_REASON_OPTIONS,
  ASK_WHEN_OPTIONS,
  REQUEST_MOVE_CONFIRMS,
  REQUEST_MOVE_LABELS,
  REQUEST_REASONS_DRAFT_LINE,
  REQUEST_TEXT_MARKS,
  REQUEST_WORD_CONTEXT,
  ageWords,
  agoWords,
  earlierRequestLine,
  requestClosedWords,
  requestEventLine,
  requestEventWords,
  requestLineWords,
  requestText,
  requestTextMark,
  requestToldWords,
  requestWhenWords,
} from './requestViews';

afterEach(() => {
  setActiveI18n(null);
});

const NOW = new Date('2026-06-01T08:04:00.000Z');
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
  closedAt: null,
  closedById: null,
  closedByName: null,
  closeReason: null,
  caseId: null,
  recipientCount: 2,
  createdAt: '2026-06-01T08:00:00.000Z',
  updatedAt: '2026-06-01T08:00:00.000Z',
  ...over,
});
const about = (over: Partial<RequestAbout> = {}): RequestAbout =>
  ({ moves: [], patientInitials: 'Z.M.', recordNumber: '10023', askedByLeads: [], heldByLeads: [], canOpenChart: false, localStaff: false, casePlannedOn: null, ...over }) as RequestAbout;

/** The words of the lists, and every other fixed text the file exports. */
const listWords = [...Object.values(REQUEST_REASON_LABELS), ...ASK_WHEN_OPTIONS.map((o) => o.label), ...Object.values(REQUEST_MOVE_LABELS)];
function exportedSentences(): string[] {
  const out: string[] = [];
  const skip = new Set(['REQUEST_WORD_CONTEXT', 'REQUEST_REASONS_DRAFT_LINE', 'REQUEST_MOVE_LABELS', 'ASK_REASON_OPTIONS', 'ASK_WHEN_OPTIONS', 'REQUEST_TEXT_MARKS']);
  for (const [name, value] of Object.entries(views)) {
    if (skip.has(name)) continue;
    if (typeof value === 'string') out.push(value);
  }
  for (const asked of Object.values(REQUEST_MOVE_CONFIRMS)) out.push(asked!.title, asked!.description);
  return out;
}
/** The one sentence the file keeps to itself: what follows who was told once a request was passed up. */
const passedUp = requestToldWords(row({ toldAgainAt: '2026-06-01T08:10:00.000Z' }), about()).replace('2 people were told. ', '');

describe('every fixed text is marked once', () => {
  test('the words of the lists, with the context of a request', () => {
    expect(listWords.length).toBe(15);
    expect(ASK_REASON_OPTIONS.map((o) => o.label)).toEqual(Object.values(REQUEST_REASON_LABELS));
    expect(listWords.filter((w) => requestTextMark(w) !== 'word')).toEqual([]);
    expect(new Set(listWords).size).toBe(REQUEST_TEXT_MARKS.words);
  });

  test('the titles, buttons and sentences, plainly', () => {
    const sentences = exportedSentences();
    expect(sentences.length).toBeGreaterThan(40);
    expect(sentences.filter((s) => requestTextMark(s) !== 'sentence')).toEqual([]);
    expect(passedUp.startsWith('Still not taken after 10 minutes')).toBe(true);
    expect(requestTextMark(passedUp)).toBe('sentence');
  });

  test('no mark is left without its text, and none is listed twice', () => {
    expect(new Set([...exportedSentences(), passedUp]).size).toBe(REQUEST_TEXT_MARKS.sentences);
  });

  test('the draft line beside the reasons is the record\'s own word, marked with the record\'s lists', () => {
    expect(REQUEST_REASONS_DRAFT_LINE).toBe(DRAFT_LABEL);
    expect(requestTextMark(REQUEST_REASONS_DRAFT_LINE)).toBeNull();
  });

  test('the context is one no other list uses', () => {
    expect(REQUEST_WORD_CONTEXT).toBe('anesthesia request');
    expect(REQUEST_WORD_CONTEXT).not.toBe(RECORD_WORD_CONTEXT);
  });
});

/** A reader whose catalog holds the given texts, each "translated" as the English between two marks. */
const marked = (text: string) => `«${text}»`;
function reader(lang: 'de' | 'ar', plain: readonly string[], words: readonly string[] = [], more: Catalog = {}) {
  const catalog: Record<string, string> = { ...more };
  for (const text of plain) catalog[messageKey(text)] = marked(text);
  for (const text of words) catalog[messageKey(text, REQUEST_WORD_CONTEXT)] = marked(text);
  return createI18n(lang, catalog);
}

describe('English is what it was', () => {
  test('a constant comes back as it is', () => {
    for (const text of [...listWords, ...exportedSentences(), passedUp, DRAFT_LABEL]) {
      expect(requestText(text)).toBe(text);
      expect(requestText(text, RECORD_ENGLISH)).toBe(text);
    }
  });

  test('with no reader named the words are English, whatever language the screen reads in', () => {
    const everything = [...listWords, ...exportedSentences(), 'Asked by {name}', '{minutes} min', '{age} ago'];
    const german = reader('de', everything, listWords);
    setActiveI18n(german);
    const words = requestLineWords(row(), about(), NOW);
    expect(words).toMatchObject({ initials: 'Z.M.', recordNumber: '#10023', reason: 'Nerve block', when: 'Now', askedBy: 'Asked by Made-up Surgeon', asked: '4 min ago' });
    expect(requestToldWords(row(), about())).toBe('2 people were told.');
    expect(requestText(views.ASK_BUTTON)).toBe('Ask for anesthesia');
    // The same call with that reader named is theirs.
    expect(requestLineWords(row(), about(), NOW, german).askedBy).toBe('«Asked by Made-up Surgeon»');
  });

  test('ages, and one person or several', () => {
    const at = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
    expect([0, 4, 59, 60, 47 * 60, 48 * 60, 72 * 60].map((m) => ageWords(at(m), NOW))).toEqual(['0 min', '4 min', '59 min', '1 h', '47 h', '2 days', '3 days']);
    expect([0, 4, 60, 48 * 60].map((m) => agoWords(at(m), NOW))).toEqual(['just now', '4 min ago', '1 h ago', '2 days ago']);
    expect(ageWords('not a time', NOW)).toBe('');
    expect(agoWords(null, NOW)).toBe('');
    expect(requestToldWords(row({ recipientCount: 1 }), about())).toBe('1 person was told.');
    expect(requestToldWords(row({ recipientCount: 12 }), about())).toBe('12 people were told.');
  });

  test('how a request ended, with and without a name', () => {
    expect(requestClosedWords({ closeReason: 'withdrawn', closedByName: 'Made-up Surgeon' })).toBe('Withdrawn by Made-up Surgeon.');
    expect(requestClosedWords({ closeReason: 'withdrawn', closedByName: null })).toBe('Withdrawn.');
    expect(requestClosedWords({ closeReason: 'done', closedByName: 'Made-up Surgeon' })).toBe('Closed as done by Made-up Surgeon.');
    expect(requestClosedWords({ closeReason: 'done', closedByName: null })).toBe('Closed as done.');
    expect(requestClosedWords({ closeReason: 'case_made', closedByName: 'Made-up Surgeon' })).toBe('Closed: a case was made for the patient.');
  });

  test('the history, a line with its time, and an earlier request', () => {
    const event = (what: string, byName: string | null = 'Made-up Surgeon', toName: string | null = null) => ({ what, byName, toName }) as Parameters<typeof requestEventWords>[0];
    expect(['asked', 'told', 'told_again', 'taken', 'given_back', 'withdrawn', 'closed'].map((what) => requestEventWords(event(what)))).toEqual([
      'Asked by Made-up Surgeon',
      'A notice was sent',
      'Still not taken: passed up once',
      'Taken by Made-up Surgeon',
      'Given back by Made-up Surgeon',
      'Withdrawn by Made-up Surgeon',
      'Closed by Made-up Surgeon',
    ]);
    expect(requestEventWords(event('given_to', 'Made-up Lead', 'Made-up Anesthetist'))).toBe('Given to Made-up Anesthetist by Made-up Lead');
    expect(requestEventWords(event('given_to', null, null))).toBe('Given to someone by someone');
    expect(requestEventWords(event('closed', null))).toBe('Closed');
    expect(requestEventLine(event('taken'), 'Mon 1 Jun 08:04')).toBe('Mon 1 Jun 08:04: Taken by Made-up Surgeon');
    expect(requestLineWords(row({ heldById: 'user-2', heldByName: null, heldSince: '2026-06-01T08:02:00.000Z' }), about(), NOW).takenBy).toBe('Taken by someone');
    expect(earlierRequestLine(row({ urgency: 'later', wantedOn: '2026-06-04', closeReason: 'withdrawn', closedByName: 'Made-up Surgeon' }), 'a time')).toBe(
      'Nerve block · Later, Thu 4 Jun · asked by Made-up Surgeon, a time. Withdrawn by Made-up Surgeon.',
    );
  });
});

describe('a reader of another language', () => {
  test('gets a word of a list by the request\'s context, and a sentence plainly', () => {
    const german = reader('de', [views.ASK_BUTTON], ['Nerve block', 'Now']);
    expect(requestText('Nerve block', german)).toBe('«Nerve block»');
    expect(requestText('Now', german)).toBe('«Now»');
    expect(requestText(views.ASK_BUTTON, german)).toBe('«Ask for anesthesia»');
    // The same English under another meaning is another row: it is not taken for this one.
    const otherMeaning = createI18n('de', { [messageKey('Now')]: 'the tab', [messageKey('Nerve block', RECORD_WORD_CONTEXT)]: 'the technique' });
    expect(requestText('Now', otherMeaning)).toBe('Now');
    expect(requestText('Nerve block', otherMeaning)).toBe('Nerve block');
  });

  test('the draft line reads as the record\'s lists have it', () => {
    const german = createI18n('de', { [messageKey(DRAFT_LABEL, RECORD_WORD_CONTEXT)]: '«draft»' });
    expect(requestText(REQUEST_REASONS_DRAFT_LINE, german)).toBe('«draft»');
  });

  test('a line: the name, the record number and the day inside it are as they came', () => {
    const german = reader('de', ['Asked by {name}', 'Taken by {name}', '{minutes} min', '{age} ago', 'Later, {day}', 'A case is planned for {day}.', 'Not taken, {age}'], ['Nerve block']);
    const words = requestLineWords(
      row({ urgency: 'later', wantedOn: '2026-06-04', heldById: 'user-2', heldByName: 'Made-up Anesthetist', heldSince: '2026-06-01T08:02:00.000Z' }),
      about({ casePlannedOn: '2026-06-05' }),
      NOW,
      german,
    );
    expect(words).toMatchObject({
      initials: 'Z.M.',
      recordNumber: '#10023',
      reason: '«Nerve block»',
      when: '«Later, Thu 4 Jun»',
      askedBy: '«Asked by Made-up Surgeon»',
      asked: '««4 min» ago»',
      takenBy: '«Taken by Made-up Anesthetist»',
      taken: '««2 min» ago»',
      casePlanned: '«A case is planned for Fri 5 Jun.»',
    });
    const passed = requestLineWords(row({ toldAgainAt: '2026-06-01T08:02:00.000Z' }), about(), NOW, german);
    expect(passed.notTaken).toBe('«Not taken, «4 min»»');
  });

  test('who was told: one, several, nobody, and once passed up', () => {
    const forms = pluralMessage({ one: '# person was told.', other: '# people were told.' });
    const german = reader('de', [views.NOBODY_COULD_BE_TOLD, views.LATER_TELLS_NOBODY, views.LOCAL_STAFF_NO_NOTICE, passedUp], [], {
      [messageKey(forms)]: '{count, plural, one {«# was told»} other {«# were told»}}',
    });
    expect(requestToldWords(row({ recipientCount: 1 }), about(), german)).toBe('«1 was told»');
    expect(requestToldWords(row({ recipientCount: 3 }), about(), german)).toBe('«3 were told»');
    expect(requestToldWords(row({ recipientCount: 0 }), about(), german)).toBe(marked(views.NOBODY_COULD_BE_TOLD));
    expect(requestToldWords(row({ urgency: 'later' }), about(), german)).toBe(marked(views.LATER_TELLS_NOBODY));
    expect(requestToldWords(row(), about({ localStaff: true }), german)).toBe(marked(views.LOCAL_STAFF_NO_NOTICE));
    expect(requestToldWords(row({ toldAgainAt: '2026-06-01T08:10:00.000Z' }), about(), german)).toBe(`«2 were told» ${marked(passedUp)}`);
  });

  test('the history and an earlier request', () => {
    const german = reader('de', ['{time}: {event}', 'Given to {to} by {name}', 'someone', '{reason} · {when} · asked by {name}, {time}.', 'Withdrawn by {name}.'], ['Other'], {
      [messageKey('Closed', REQUEST_WORD_CONTEXT)]: '«Closed»',
    });
    expect(requestEventLine({ what: 'given_to', byName: null, toName: 'Made-up Anesthetist' }, 'a time', german)).toBe('«a time: «Given to Made-up Anesthetist by «someone»»»');
    expect(requestEventWords({ what: 'closed', byName: null, toName: null }, german)).toBe('«Closed»');
    expect(earlierRequestLine(row({ reason: 'other', reasonOther: null, closeReason: 'withdrawn', closedByName: 'Made-up Surgeon' }), 'a time', german)).toBe(
      '««Other» · Now · asked by Made-up Surgeon, a time.» «Withdrawn by Made-up Surgeon.»',
    );
  });

  test('a text with no translation yet is the English, and on a right-to-left screen it is kept whole', () => {
    const arabic = createI18n('ar', {});
    const words = requestLineWords(row(), about(), NOW, arabic);
    expect(stripIsolates(words.askedBy)).toBe('Asked by Made-up Surgeon');
    expect(stripIsolates(words.reason)).toBe('Nerve block');
    // Initials and a record number keep their own direction inside right-to-left text.
    expect(words.initials).not.toBe('Z.M.');
    expect(stripIsolates(words.initials)).toBe('Z.M.');
    expect(words.recordNumber).not.toBe('#10023');
    expect(stripIsolates(words.recordNumber ?? '')).toBe('#10023');
    expect(requestLineWords(row(), about({ patientInitials: '', recordNumber: null }), NOW, arabic)).toMatchObject({ initials: '', recordNumber: null });
  });
});

describe('never looked up', () => {
  // A catalog that would translate anything it is asked for, under either key.
  const greedy = (texts: readonly string[]) => reader('de', texts, texts);

  test('what a person typed under Other, even when it is a word of the lists', () => {
    const german = greedy(['Now', 'Airway help', 'a made-up reason', 'Other']);
    for (const typed of ['Now', 'Airway help', 'a made-up reason']) {
      expect(requestLineWords(row({ reason: 'other', reasonOther: typed }), about(), NOW, german).reason).toBe(typed);
      expect(earlierRequestLine(row({ reason: 'other', reasonOther: typed, closeReason: 'done' }), 't', german)).toContain(`${typed} · `);
    }
    // A reason the list does not know reads as what was typed, or as "Other" in the reader's word.
    expect(requestLineWords(row({ reason: 'not on the list' as never, reasonOther: 'Now' }), about(), NOW, german).reason).toBe('Now');
    expect(requestLineWords(row({ reason: 'other', reasonOther: '  ' }), about(), NOW, german).reason).toBe('«Other»');
    // A reason of the list ignores what stands in the typed field.
    expect(requestLineWords(row({ reason: 'airway_help', reasonOther: 'Now' }), about(), NOW, german).reason).toBe('«Airway help»');
  });

  test('a name, a record number, and a sentence the server sent', () => {
    const german = greedy(['Made-up Surgeon', '#10023', 'Z.M.', TAKE_REFUSED_MESSAGE, 'Asked by {name}']);
    for (const text of ['Made-up Surgeon', '#10023', 'Z.M.', TAKE_REFUSED_MESSAGE, 'This patient already has an open request for anesthesia.']) {
      expect(requestText(text, german)).toBe(text);
    }
    const words = requestLineWords(row(), about(), NOW, german);
    expect(words.askedBy).toBe('«Asked by Made-up Surgeon»');
    expect(words.initials).toBe('Z.M.');
    expect(words.recordNumber).toBe('#10023');
  });
});
