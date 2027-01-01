// The phone's calls to the request routes, read in another language
// (services/anesthesiaRequests.ts). Held here:
// - a sentence the server sent is handed on as it came and is never looked up, also when the
//   reader would have a text for it, with or without a list of details;
// - the three sentences the phone writes itself, for lack of a server's, are the reader's;
// - what is sent to the server is the same whatever the language.
// The reader answers for every text with the English between « and » (testing/everyTextReader.ts).
// English itself is held by anesthesiaRequests.test.ts, unchanged.
import { GIVE_TO_TARGET_MESSAGE, TAKE_REFUSED_MESSAGE } from '@firstline/shared/anesthesia';
import { PATIENT_A, REQUEST_NOW, TAKER } from '../../testing/anesthesiaRequestRows';
import { read, readEveryText, stopReading } from '../../testing/everyTextReader';
import { REQUEST_NOT_SENT_NO_CONNECTION } from '../../utils/anesthesia/requests';

let mockToken: string | null = 'made-up-token';
jest.mock('../TokenStorage', () => ({ TokenStorage: { getAuthToken: () => mockToken } }));
jest.mock('../api', () => ({ apiClient: { getBaseUrl: () => 'https://server.test' } }));
jest.mock('../phoneApp', () => ({ phoneAppHeaders: () => ({}) }));
jest.mock('../sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));

import { askForAnesthesia, moveRequest, refusalSentence } from '../anesthesiaRequests';

const sent: Array<{ body: unknown }> = [];
let respond: () => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
const answer = (status: number, body: unknown) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

const realFetch = global.fetch;
beforeEach(() => {
  sent.length = 0;
  mockToken = 'made-up-token';
  global.fetch = jest.fn(async (_url: unknown, init?: { body?: string }) => {
    sent.push({ body: init?.body ? JSON.parse(init.body) : undefined });
    return respond();
  }) as unknown as typeof fetch;
  readEveryText();
});
afterEach(() => {
  stopReading();
});
afterAll(() => {
  global.fetch = realFetch;
});

describe('a sentence the server sent', () => {
  it('is handed on as it came', async () => {
    for (const sentence of [TAKE_REFUSED_MESSAGE, 'Made-up Anesthetist already took this request.', 'Now']) {
      respond = answer(409, { error: sentence, code: 'refused' });
      expect(await moveRequest(REQUEST_NOW, 'take')).toEqual({ ok: false, status: 409, code: 'refused', message: sentence });
    }
  });

  it('with a list of details is the details as they came', async () => {
    respond = answer(400, { error: 'Invalid request', code: 'invalid', details: [GIVE_TO_TARGET_MESSAGE] });
    expect((await moveRequest(REQUEST_NOW, 'give_to', TAKER)) as { message: string }).toMatchObject({ message: GIVE_TO_TARGET_MESSAGE });
    expect(refusalSentence(409, { error: 'A sentence.', details: ['And more.'] })).toBe('A sentence. And more.');
  });
});

describe('the sentences the phone writes itself', () => {
  it('a server that sent no sentence: the reader’s words around the status', () => {
    expect(refusalSentence(500, null)).toBe(read('The server answered 500.'));
  });

  it('a call that did not reach the server', async () => {
    respond = async () => {
      throw new Error('Network request failed');
    };
    expect(await moveRequest(REQUEST_NOW, 'take')).toEqual({ ok: false, status: 0, code: null, message: read(REQUEST_NOT_SENT_NO_CONNECTION) });
  });

  it('no sign-in: nothing is sent', async () => {
    mockToken = null;
    const res = await askForAnesthesia({ patientId: PATIENT_A, reason: 'line', reasonOther: null, urgency: 'later', wantedOn: null });
    expect(res).toMatchObject({ ok: false, status: 401, message: read('Sign in again.') });
    expect(sent).toHaveLength(0);
  });
});

describe('what is sent', () => {
  it('is the list’s own values and what was typed, whatever the language', async () => {
    respond = answer(400, { error: 'A made-up refusal.' });
    await askForAnesthesia({ patientId: PATIENT_A, reason: 'other', reasonOther: 'Now', urgency: 'now', wantedOn: null });
    expect(sent[0].body).toEqual({ patientId: PATIENT_A, reason: 'other', reasonOther: 'Now', urgency: 'now', wantedOn: null });
  });
});
