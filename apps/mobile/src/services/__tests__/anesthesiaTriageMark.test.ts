// The phone's one write to the clearance route (services/anesthesiaClearance.ts, saveTriageMark):
// - it is the web's call: POST /api/anesthesia/clearance { patientId, cleared }, signed with the
//   phone's token, once per call;
// - a refusal is the server's own sentence, as it came, in any language;
// - a server that was not reached answers status 0 and says nothing was sent; nothing is queued
//   and nothing is tried again;
// - nothing throws.
// Made-up people only.
import { TRIAGE_MARK_NOT_ALLOWED, TRIAGE_MARK_NOT_NEEDED } from '@firstline/shared/anesthesia';
import { createI18n, setActiveI18n } from '@firstline/shared/i18n';
import { TRIAGE_MARK_NOT_SAVED, TRIAGE_MARK_NO_CONNECTION } from '../../utils/anesthesia/assessment';

let mockToken: string | null = 'made-up-token';
jest.mock('../TokenStorage', () => ({ TokenStorage: { getAuthToken: () => mockToken } }));
jest.mock('../api', () => ({ apiClient: { getBaseUrl: () => 'https://server.test', get: jest.fn() } }));
jest.mock('../phoneApp', () => ({ phoneAppHeaders: () => ({}) }));
const mockUnauthorized = jest.fn();
jest.mock('../sessionEvents', () => ({ sessionEvents: { emitUnauthorized: () => mockUnauthorized() } }));

import { saveTriageMark } from '../anesthesiaClearance';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const clearance = {
  rule: 'both',
  needed: ['triage', 'anesthesia'],
  status: 'Pre-Op / Not Cleared',
  triage: { cleared: true, fromStatus: false, markedByName: 'Made-up Triage', markedAt: new Date(2026, 2, 3, 9, 30).toISOString() },
  anesthesia: { ready: false, assessmentId: null, byName: null, at: null },
  missing: ['anesthesia'],
  triageMarkByHand: true,
};

type Sent = { url: string; method: string; headers: Record<string, string>; body: unknown };
const sent: Sent[] = [];
let respond: () => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
const answer = (status: number, body: unknown) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

const realFetch = global.fetch;
beforeEach(() => {
  sent.length = 0;
  mockToken = 'made-up-token';
  mockUnauthorized.mockClear();
  respond = answer(200, clearance);
  global.fetch = jest.fn(async (url: unknown, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
    sent.push({ url: String(url), method: init?.method ?? 'GET', headers: init?.headers ?? {}, body: init?.body ? JSON.parse(init.body) : undefined });
    return respond();
  }) as unknown as typeof fetch;
});
afterEach(() => setActiveI18n(null));
afterAll(() => {
  global.fetch = realFetch;
});

describe('the call', () => {
  it('is the web\'s: one POST with the patient and the mark, signed with the phone\'s token', async () => {
    expect(await saveTriageMark(PATIENT, true)).toEqual({ ok: true });
    expect(await saveTriageMark(PATIENT, false)).toEqual({ ok: true });
    expect(sent).toEqual([
      { url: 'https://server.test/api/anesthesia/clearance', method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer made-up-token' }), body: { patientId: PATIENT, cleared: true } },
      { url: 'https://server.test/api/anesthesia/clearance', method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer made-up-token' }), body: { patientId: PATIENT, cleared: false } },
    ]);
  });

  it('signed out: nothing is sent', async () => {
    mockToken = null;
    expect((await saveTriageMark(PATIENT, true)).ok).toBe(false);
    expect(sent).toEqual([]);
  });
});

describe('a refusal', () => {
  it.each([
    ['this account may not', 403, { error: TRIAGE_MARK_NOT_ALLOWED, code: 'not_allowed' }, TRIAGE_MARK_NOT_ALLOWED],
    ['the organization does not ask for the mark by hand', 400, { error: TRIAGE_MARK_NOT_NEEDED, code: 'invalid' }, TRIAGE_MARK_NOT_NEEDED],
    ['the record is switched off', 403, { error: 'A made-up sentence about the record being off.', code: 'feature_off' }, 'A made-up sentence about the record being off.'],
    ['a list of details', 400, { error: 'Invalid request', code: 'invalid', details: ['patientId must be a uuid.'] }, 'patientId must be a uuid.'],
  ])('%s: the server\'s sentence as it came, also in another language', async (_name, status, body, sentence) => {
    // A stand-in catalog with a row for the server's sentence: it is not looked up.
    setActiveI18n(createI18n('de', { [sentence]: 'ZZ FALSCH' }));
    respond = answer(status, body);
    expect(await saveTriageMark(PATIENT, true)).toEqual({ ok: false, status, message: sentence });
    expect(sent).toHaveLength(1);
  });

  it('a signed-out answer tells the session, once', async () => {
    respond = answer(401, { error: 'Unauthorized' });
    expect(await saveTriageMark(PATIENT, true)).toEqual({ ok: false, status: 401, message: 'Unauthorized' });
    expect(mockUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('an answer without a sentence, or one that is not the route\'s shape, says the web\'s words', async () => {
    respond = answer(500, null);
    expect(await saveTriageMark(PATIENT, true)).toEqual({ ok: false, status: 500, message: TRIAGE_MARK_NOT_SAVED });
    respond = answer(200, { something: 'else' });
    expect(await saveTriageMark(PATIENT, true)).toEqual({ ok: false, status: 200, message: TRIAGE_MARK_NOT_SAVED });
    setActiveI18n(createI18n('de', { [TRIAGE_MARK_NOT_SAVED]: 'ZZ nicht gespeichert' }));
    expect((await saveTriageMark(PATIENT, true) as { message: string }).message).toBe('ZZ nicht gespeichert');
  });
});

describe('no connection', () => {
  it('answers status 0 and says that nothing was sent and nothing is kept; it is not tried again', async () => {
    respond = async () => {
      throw new TypeError('Network request failed');
    };
    expect(await saveTriageMark(PATIENT, true)).toEqual({ ok: false, status: 0, message: TRIAGE_MARK_NO_CONNECTION });
    expect(sent).toHaveLength(1);
    setActiveI18n(createI18n('de', { [TRIAGE_MARK_NO_CONNECTION]: 'ZZ keine Verbindung' }));
    expect(await saveTriageMark(PATIENT, false)).toEqual({ ok: false, status: 0, message: 'ZZ keine Verbindung' });
  });
});
