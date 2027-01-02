// The phone's request words in the screen's language (utils/anesthesia/requests.ts). Held here:
// - the phone's own sentences are each marked once for the list of texts, and nothing else is;
// - English is what it was: every helper gives the text the constants give;
// - with a reader, a fixed text comes through it, the shared ones and the phone's own alike;
// - a name, what a person typed, a record number and a sentence the server sent never do, even
//   handed to `requestSaid()` and even when the reader would have a text for them;
// - a list of choices keeps its values, which are sent; only the labels are the reader's.
// The reader here answers for every text with the English between two marks (testing/
// everyTextReader.ts). What the screens draw is held by requests.language.test.tsx.
import { setLanguage, stripIsolates } from '@firstline/shared/i18n';
import {
  ASK_BUTTON,
  ASK_REASON_OPTIONS,
  ASK_WHEN_OPTIONS,
  NOBODY_TOOK_IT_YET,
  OPEN_CHART_LINK,
  REQUESTS_QUEUE_TITLE,
  REQUEST_MOVE_LABELS,
  REQUEST_REASONS,
  TAKE_REFUSED_MESSAGE,
  TAKING_OPENS_THE_CHART,
  WHO_CAN_TAKE,
} from '@firstline/shared/anesthesia';
import { PATIENT_A, NOW, aboutOf, sentRow } from '../../testing/anesthesiaRequestRows';
import { read, readEveryText, stopReading } from '../../testing/everyTextReader';
import {
  ASK_NEEDS_CONNECTION,
  OPEN_THE_THEATRE_LIST,
  PHONE_REQUEST_SENTENCES,
  REQUEST_NEEDS_CONNECTION,
  REQUEST_NEEDS_CONNECTION_LINE,
  REQUEST_NOT_SENT_NO_CONNECTION,
  SHOWN_FROM_THIS_PHONE,
  askNeedsConnection,
  chartLinkSpokenLabel,
  lineWordsOnPhone,
  moveLabel,
  moveSpokenLabel,
  queueTitle,
  requestSaid,
  requestSaidTogether,
  requestsLinkLabel,
  requestsLinkTitle,
  shownChoices,
  toldWordsOnPhone,
} from '../anesthesia/requests';

afterEach(() => {
  stopReading();
});

const OWN = [REQUEST_NEEDS_CONNECTION, REQUEST_NEEDS_CONNECTION_LINE, REQUEST_NOT_SENT_NO_CONNECTION, SHOWN_FROM_THIS_PHONE, OPEN_THE_THEATRE_LIST];

describe('the phone’s own sentences', () => {
  it('are each marked once, plainly, and nothing else is marked there', () => {
    expect(PHONE_REQUEST_SENTENCES.map((m) => m.message).sort()).toEqual([...OWN].sort());
    expect(PHONE_REQUEST_SENTENCES.every((m) => m.context === undefined)).toBe(true);
  });
});

describe('English is what it was', () => {
  it('a fixed text, a name and a sentence of the server all come back as they are', () => {
    for (const text of [...OWN, ASK_BUTTON, NOBODY_TOOK_IT_YET, REQUEST_MOVE_LABELS.take, 'Made-up Surgeon', TAKE_REFUSED_MESSAGE, '']) {
      expect(requestSaid(text)).toBe(text);
    }
    expect(requestSaidTogether(TAKING_OPENS_THE_CHART, WHO_CAN_TAKE)).toBe(`${TAKING_OPENS_THE_CHART} ${WHO_CAN_TAKE}`);
  });

  it('the helpers give the text the constants give', () => {
    expect(askNeedsConnection()).toBe(ASK_NEEDS_CONNECTION);
    expect(queueTitle(2)).toBe(`${REQUESTS_QUEUE_TITLE} (2)`);
    expect(requestsLinkTitle(2, null)).toBe(`${REQUESTS_QUEUE_TITLE} (2)`);
    expect(requestsLinkTitle(2, 'Made-up Mission')).toBe(`${REQUESTS_QUEUE_TITLE} (2) · Made-up Mission`);
    expect(requestsLinkLabel(1, null)).toBe(`${REQUESTS_QUEUE_TITLE} (1): ${OPEN_THE_THEATRE_LIST}`);
    expect(requestsLinkLabel(3, 'Made-up Mission')).toBe(`${REQUESTS_QUEUE_TITLE} (3), Made-up Mission: ${OPEN_THE_THEATRE_LIST}`);
    expect(moveLabel('take', false)).toBe(REQUEST_MOVE_LABELS.take);
    expect(moveLabel('give_back', true)).toBe(`${REQUEST_MOVE_LABELS.give_back}…`);
    expect(moveSpokenLabel('take', 'Z.M.')).toBe(`${REQUEST_MOVE_LABELS.take}: request for Z.M.`);
    expect(chartLinkSpokenLabel('Z.M.')).toBe(`${OPEN_CHART_LINK}: Z.M.`);
    expect(shownChoices(ASK_REASON_OPTIONS)).toEqual([...ASK_REASON_OPTIONS]);
    expect(shownChoices(ASK_WHEN_OPTIONS)).toEqual([...ASK_WHEN_OPTIONS]);
  });
});

describe('with a reader', () => {
  beforeEach(() => readEveryText());

  it('a fixed text comes through it: the shared words and the phone’s own', () => {
    for (const text of [...OWN, ASK_BUTTON, NOBODY_TOOK_IT_YET, WHO_CAN_TAKE, REQUEST_MOVE_LABELS.take, 'Nerve block', 'Now']) {
      expect(requestSaid(text)).toBe(read(text));
    }
    expect(requestSaidTogether(TAKING_OPENS_THE_CHART, WHO_CAN_TAKE)).toBe(`${read(TAKING_OPENS_THE_CHART)} ${read(WHO_CAN_TAKE)}`);
  });

  it('a name, what was typed and a sentence of the server never do, though this reader has a text for anything', () => {
    for (const text of ['Made-up Surgeon', 'a made-up reason', '#10023', 'Z.M.', TAKE_REFUSED_MESSAGE, 'This patient already has an open request for anesthesia.', 'The server answered 500.']) {
      expect(requestSaid(text)).toBe(text);
    }
  });

  it('the helpers put the reader’s words around what is not theirs', () => {
    expect(askNeedsConnection()).toBe(read(`${read(ASK_BUTTON)}: needs a connection`));
    expect(queueTitle(2)).toBe(read(`${read(REQUESTS_QUEUE_TITLE)} (2)`));
    expect(requestsLinkTitle(2, 'Made-up Mission')).toBe(read(`${queueTitle(2)} · Made-up Mission`));
    expect(requestsLinkLabel(3, 'Made-up Mission')).toBe(read(`${queueTitle(3)}, Made-up Mission: ${read(OPEN_THE_THEATRE_LIST)}`));
    expect(requestsLinkLabel(1, null)).toBe(read(`${queueTitle(1)}: ${read(OPEN_THE_THEATRE_LIST)}`));
    expect(moveLabel('take', true)).toBe(read(`${read(REQUEST_MOVE_LABELS.take)}…`));
    expect(moveSpokenLabel('take', 'Z.M.')).toBe(read(`${read(REQUEST_MOVE_LABELS.take)}: request for Z.M.`));
    expect(chartLinkSpokenLabel('Z.M.')).toBe(read(`${read(OPEN_CHART_LINK)}: Z.M.`));
  });

  it('a list of choices keeps its values; only the labels are the reader’s', () => {
    const reasons = shownChoices(ASK_REASON_OPTIONS);
    expect(reasons.map((o) => o.value)).toEqual([...REQUEST_REASONS]);
    expect(reasons.map((o) => o.label)).toEqual(ASK_REASON_OPTIONS.map((o) => read(o.label)));
    expect(shownChoices(ASK_WHEN_OPTIONS)).toEqual([
      { value: 'now', label: read('Now') },
      { value: 'later', label: read('Later') },
    ]);
    // The shared lists themselves are not written to.
    expect(ASK_WHEN_OPTIONS.map((o) => o.label)).toEqual(['Now', 'Later']);
  });

  it('a line and who was told are written for this phone’s reader', () => {
    const item = { row: sentRow({ reason: 'other', reasonOther: 'a made-up reason' }), about: aboutOf([]) };
    const words = lineWordsOnPhone(item, NOW);
    expect(words).toMatchObject({ initials: 'Z.M.', recordNumber: '#10023', reason: 'a made-up reason', when: read('Now'), askedBy: read('Asked by Made-up Surgeon') });
    expect(toldWordsOnPhone(item)).toBe(read('2 people were told.'));
    // Before the server answers, the initials are the phone's own: bare too.
    const own = lineWordsOnPhone({ row: sentRow(), about: null }, NOW, new Map([[PATIENT_A, 'Z.M.']]));
    expect(own).toMatchObject({ initials: 'Z.M.', recordNumber: null, reason: read('Nerve block') });
  });
});

describe('on a right-to-left screen', () => {
  it('initials from the phone’s own list keep their direction, as the server’s do', () => {
    setLanguage('ar', {});
    const own = lineWordsOnPhone({ row: sentRow(), about: null }, NOW, new Map([[PATIENT_A, 'Z.M.']]));
    expect(own.initials).not.toBe('Z.M.');
    expect(stripIsolates(own.initials)).toBe('Z.M.');
    expect(lineWordsOnPhone({ row: sentRow(), about: null }, NOW).initials).toBe('');
  });
});
