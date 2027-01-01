// The phone's four calls to the request routes (services/anesthesiaRequests.ts). Held here:
// - each call goes to the route the web calls, with the method that route has, signed with
//   the phone's token;
// - an answer is handed on as it came, its list of moves included;
// - a refusal is the server's own sentence, put together the way the web puts it together
//   (a list of details where the route sends one);
// - a server that was not reached answers status 0 with a sentence that says nothing was sent;
// - nothing throws and nothing is queued.
// Made-up people only.
import { GIVE_TO_TARGET_MESSAGE, TAKE_REFUSED_MESSAGE } from '@firstline/shared/anesthesia';
import { MISSION, PATIENT_A, REQUEST_NOW, TAKER, aboutOf, answerOf, sentRow } from '../../testing/anesthesiaRequestRows';
import { REQUEST_NOT_SENT_NO_CONNECTION } from '../../utils/anesthesia/requests';

let mockToken: string | null = 'made-up-token';
jest.mock('../TokenStorage', () => ({ TokenStorage: { getAuthToken: () => mockToken } }));
jest.mock('../api', () => ({ apiClient: { getBaseUrl: () => 'https://server.test' } }));
jest.mock('../phoneApp', () => ({ phoneAppHeaders: () => ({}) }));
const mockUnauthorized = jest.fn();
jest.mock('../sessionEvents', () => ({ sessionEvents: { emitUnauthorized: () => mockUnauthorized() } }));

import {
  askForAnesthesia,
  fetchMissionRequests,
  fetchPatientRequests,
  fetchRequest,
  fetchRequestWithPeople,
  moveRequest,
  refusalSentence,
} from '../anesthesiaRequests';

type Sent = { url: string; method: string; headers: Record<string, string>; body: unknown };
const sent: Sent[] = [];
let respond: () => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
const answer = (status: number, body: unknown) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

const realFetch = global.fetch;
beforeEach(() => {
  sent.length = 0;
  mockToken = 'made-up-token';
  mockUnauthorized.mockClear();
  respond = answer(200, answerOf([{ row: sentRow(), about: aboutOf(['take']) }]));
  global.fetch = jest.fn(async (url: unknown, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    sent.push({ url: String(url), method: init?.method ?? 'GET', headers: init?.headers ?? {}, body: init?.body ? JSON.parse(init.body) : undefined });
    return respond();
  }) as unknown as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
});

describe('the calls', () => {
  it('read a patient’s requests, a list’s queue, one request, and the people it can be given to', async () => {
    await fetchPatientRequests(PATIENT_A);
    await fetchMissionRequests(MISSION);
    await fetchMissionRequests(null);
    await fetchRequest(REQUEST_NOW);
    await fetchRequestWithPeople(REQUEST_NOW);
    expect(sent.map((s) => `${s.method} ${s.url}`)).toEqual([
      `GET https://server.test/api/anesthesia/requests?patientId=${PATIENT_A}`,
      `GET https://server.test/api/anesthesia/requests?missionId=${MISSION}`,
      'GET https://server.test/api/anesthesia/requests?missionId=org',
      `GET https://server.test/api/anesthesia/requests/${REQUEST_NOW}`,
      `GET https://server.test/api/anesthesia/requests/${REQUEST_NOW}?people=1`,
    ]);
    expect(sent.every((s) => s.headers.Authorization === 'Bearer made-up-token')).toBe(true);
    expect(sent.every((s) => s.body === undefined)).toBe(true);
  });

  it('ask with the form’s fields, and move with the action (and the person, for give_to)', async () => {
    await askForAnesthesia({ patientId: PATIENT_A, reason: 'nerve_block', reasonOther: null, urgency: 'now', wantedOn: null });
    await moveRequest(REQUEST_NOW, 'take');
    await moveRequest(REQUEST_NOW, 'give_to', TAKER);
    expect(sent.map((s) => `${s.method} ${s.url}`)).toEqual([
      'POST https://server.test/api/anesthesia/requests',
      `PATCH https://server.test/api/anesthesia/requests/${REQUEST_NOW}`,
      `PATCH https://server.test/api/anesthesia/requests/${REQUEST_NOW}`,
    ]);
    expect(sent[0].body).toEqual({ patientId: PATIENT_A, reason: 'nerve_block', reasonOther: null, urgency: 'now', wantedOn: null });
    expect(sent[1].body).toEqual({ action: 'take' });
    expect(sent[2].body).toEqual({ action: 'give_to', toUserId: TAKER });
  });

  it('hand an answer on as it came, its list of moves included', async () => {
    const res = await fetchMissionRequests(MISSION);
    expect(res).toEqual({ ok: true, data: answerOf([{ row: sentRow(), about: aboutOf(['take']) }]) });
  });
});

describe('a refusal', () => {
  it('is the server’s sentence as it came, with its code', async () => {
    respond = answer(403, { error: TAKE_REFUSED_MESSAGE, code: 'not_allowed' });
    expect(await moveRequest(REQUEST_NOW, 'take')).toEqual({ ok: false, status: 403, code: 'not_allowed', message: TAKE_REFUSED_MESSAGE });
    respond = answer(409, { error: 'Made-up Anesthetist already took this request.', code: 'already_taken' });
    expect(await moveRequest(REQUEST_NOW, 'take')).toEqual({ ok: false, status: 409, code: 'already_taken', message: 'Made-up Anesthetist already took this request.' });
  });

  it('with a list of details says the details, as the web reads the same body', async () => {
    respond = answer(400, { error: 'Invalid request', code: 'invalid', details: [GIVE_TO_TARGET_MESSAGE] });
    const res = await moveRequest(REQUEST_NOW, 'give_to', TAKER);
    expect(res).toEqual({ ok: false, status: 400, code: 'invalid', message: GIVE_TO_TARGET_MESSAGE });
    expect(refusalSentence(409, { error: 'A sentence.', details: ['And more.'] })).toBe('A sentence. And more.');
    expect(refusalSentence(500, null)).toBe('The server answered 500.');
  });

  it('for an ended session tells the one place that owns the session, and clears nothing here', async () => {
    respond = answer(401, { error: 'Unauthorized' });
    const res = await fetchPatientRequests(PATIENT_A);
    expect(res.ok).toBe(false);
    expect(mockUnauthorized).toHaveBeenCalledTimes(1);
  });
});

describe('without the server', () => {
  it('a call that does not reach it answers status 0 and says nothing was sent; it does not throw', async () => {
    respond = async () => {
      throw new Error('Network request failed');
    };
    const res = await moveRequest(REQUEST_NOW, 'take');
    expect(res).toEqual({ ok: false, status: 0, code: null, message: REQUEST_NOT_SENT_NO_CONNECTION });
  });

  it('without a sign-in nothing is sent at all', async () => {
    mockToken = null;
    const res = await askForAnesthesia({ patientId: PATIENT_A, reason: 'line', reasonOther: null, urgency: 'later', wantedOn: null });
    expect(res.ok).toBe(false);
    expect(sent).toHaveLength(0);
  });
});
