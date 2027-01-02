import {
  classifyUploadStatus,
  fetchForUpload,
  retryUnexpectedFailure,
  serverMessageFrom,
  SERVER_ERROR_GIVE_UP_MS,
  throwForFailedAnswer,
  UploadRefusedError,
  type ServerErrorClock,
} from '../uploadOutcome';
import { UploadRetryError } from '../uploadRoutes';
import { createUploadRefusalStore, refusalSummary, refusedEntryLabel } from '../uploadRefusals';

const answer = (status: number, body = '') => ({ status, text: async () => body });

describe('classifyUploadStatus', () => {
  it.each([
    [200, 'done'],
    [204, 'done'],
    [0, 'retry'],
    [401, 'retry'],
    [408, 'retry'],
    [429, 'retry'],
    [500, 'serverError'],
    [503, 'serverError'],
    [400, 'refused'],
    [403, 'refused'],
    [404, 'refused'],
    [409, 'refused'],
  ])('%i → %s', (status, kind) => {
    expect(classifyUploadStatus(status)).toBe(kind);
  });
});

describe('throwForFailedAnswer', () => {
  it('asks for a retry on 401 and 429, without touching the clock', async () => {
    const clock: ServerErrorClock = new Map();
    await expect(throwForFailedAnswer('x', 'k', answer(401), clock)).rejects.toBeInstanceOf(UploadRetryError);
    await expect(throwForFailedAnswer('x', 'k', answer(429), clock)).rejects.toBeInstanceOf(UploadRetryError);
    expect(clock.size).toBe(0);
  });

  it('a retry says which status asked for it', async () => {
    const clock: ServerErrorClock = new Map();
    await expect(throwForFailedAnswer('x', 'k', answer(401), clock)).rejects.toMatchObject({ status: 401 });
    await expect(throwForFailedAnswer('x', 'k', answer(429), clock)).rejects.toMatchObject({ status: 429 });
    await expect(throwForFailedAnswer('x', 'k', answer(502), clock, 1_000_000)).rejects.toMatchObject({ status: 502 });
    // A retry with no answer from a server carries none.
    expect(new UploadRetryError('no answer').status).toBeUndefined();
  });

  it('retries a 5xx for a while, then counts it as refused', async () => {
    const clock: ServerErrorClock = new Map();
    const t0 = 1_000_000;
    await expect(throwForFailedAnswer('x', 'k', answer(502), clock, t0)).rejects.toBeInstanceOf(UploadRetryError);
    await expect(
      throwForFailedAnswer('x', 'k', answer(500), clock, t0 + SERVER_ERROR_GIVE_UP_MS - 1),
    ).rejects.toBeInstanceOf(UploadRetryError);
    const late = throwForFailedAnswer('x', 'k', answer(500, '{"error":"Boom"}'), clock, t0 + SERVER_ERROR_GIVE_UP_MS);
    await expect(late).rejects.toBeInstanceOf(UploadRefusedError);
    expect(clock.has('k')).toBe(false);
  });

  it('refuses a 4xx with the server sentence and its status', async () => {
    const err = await throwForFailedAnswer('x', 'k', answer(403, '{"error":"No access to this chart"}'), new Map()).catch(
      e => e,
    );
    expect(err).toBeInstanceOf(UploadRefusedError);
    expect(err.status).toBe(403);
    expect(err.serverMessage).toBe('No access to this chart');
  });
});

describe('retryUnexpectedFailure', () => {
  it('asks for a retry for as long as a 5xx gets, then returns so the change can be given up', () => {
    const clock: ServerErrorClock = new Map();
    const t0 = 1_000_000;
    expect(() => retryUnexpectedFailure('x', 'k', clock, t0)).toThrow(UploadRetryError);
    expect(() => retryUnexpectedFailure('x', 'k', clock, t0 + SERVER_ERROR_GIVE_UP_MS - 1)).toThrow(UploadRetryError);
    expect(() => retryUnexpectedFailure('x', 'k', clock, t0 + SERVER_ERROR_GIVE_UP_MS)).not.toThrow();
    // Given up: the next change with that key starts a new count.
    expect(clock.has('k')).toBe(false);
  });

  it('counts each change on its own', () => {
    const clock: ServerErrorClock = new Map();
    expect(() => retryUnexpectedFailure('x', 'a', clock, 0)).toThrow(UploadRetryError);
    expect(() => retryUnexpectedFailure('x', 'b', clock, SERVER_ERROR_GIVE_UP_MS)).toThrow(UploadRetryError);
    expect(() => retryUnexpectedFailure('x', 'a', clock, SERVER_ERROR_GIVE_UP_MS)).not.toThrow();
  });
});

describe('serverMessageFrom', () => {
  it('takes error or message, else a plain sentence; never an HTML page', () => {
    expect(serverMessageFrom('{"message":"Bad"}', 400)).toBe('Bad');
    expect(serverMessageFrom('<html>oops</html>', 400)).toBe('The server refused it (400).');
    expect(serverMessageFrom('', 422)).toBe('The server refused it (422).');
    expect(serverMessageFrom(JSON.stringify({ error: 'y'.repeat(300) }), 400)).toHaveLength(160);
  });
});

describe('fetchForUpload', () => {
  it('turns a request without an answer into a retry', async () => {
    await expect(
      fetchForUpload('x', async () => {
        throw new TypeError('Network request failed');
      }),
    ).rejects.toBeInstanceOf(UploadRetryError);
    await expect(fetchForUpload('x', async () => 'ok')).resolves.toBe('ok');
  });
});

describe('upload refusal store', () => {
  const refusal = (table: string, message: string) => ({
    table,
    op: 'PATCH',
    recordId: 'r',
    status: 400,
    message,
    at: '2026-12-01T00:00:00.000Z',
  });

  it('lists, tells listeners and clears', () => {
    const store = createUploadRefusalStore();
    const seen: number[] = [];
    const off = store.subscribe(list => seen.push(list.length));
    store.record(refusal('notes', 'Invalid note'));
    store.record(refusal('patients', 'Invalid gender'));
    expect(store.list()).toHaveLength(2);
    store.dismissAll();
    off();
    store.record(refusal('notes', 'x'));
    expect(seen).toEqual([1, 2, 0]);
  });

  it('summarises the latest refusal in words', () => {
    expect(refusalSummary([])).toBeNull();
    expect(refusalSummary([refusal('notes', 'Invalid note')])).toBe(
      "A note wasn't saved on the server: Invalid note",
    );
    expect(refusalSummary([refusal('notes', 'a'), refusal('patients', 'Invalid gender')])).toBe(
      "A patient change wasn't saved on the server: Invalid gender (and 1 more)",
    );
  });

  it('names the kind of entry and the chart when the refusal carries them', () => {
    const entry = { ...refusal('patient_list_items', 'Patient Not Found'), entry: 'An allergy', patientName: 'Amal Testrow' };
    expect(refusalSummary([entry])).toBe("An allergy for Amal Testrow wasn't saved on the server: Patient Not Found");
    // Without them the table's own words are used, as before.
    expect(refusalSummary([refusal('patient_list_items', 'x')])).toBe("A list entry wasn't saved on the server: x");
    expect(refusalSummary([refusal('patient_encounters', 'x')])).toBe("A visit wasn't saved on the server: x");
    expect(refusalSummary([refusal('patient_observations', 'x')])).toBe("A vital or lab result wasn't saved on the server: x");
  });

  it('says what kind of chart entry a refused change was', () => {
    expect(refusedEntryLabel('patient_list_items', 'PUT', { kind: 'allergy' })).toBe('An allergy');
    expect(refusedEntryLabel('patient_list_items', 'PUT', { kind: 'medication' })).toBe('A medicine');
    // An edit's own columns don't say the kind: it comes from the local row.
    expect(refusedEntryLabel('patient_list_items', 'PATCH', { note: 'x' }, { kind: 'problem' })).toBe('A change to a problem');
    expect(refusedEntryLabel('patient_list_items', 'PATCH', { status: 'entered_in_error' }, { kind: 'surgery' })).toBe(
      'The removal of a surgery',
    );
    // An edit queued before the removal is still an edit, whatever the local row says by now.
    expect(
      refusedEntryLabel('patient_list_items', 'PATCH', { note: 'x' }, { kind: 'surgery', status: 'entered_in_error' }),
    ).toBe('A change to a surgery');
    expect(refusedEntryLabel('patient_encounters', 'PUT', {})).toBe('A visit');
    expect(refusedEntryLabel('patient_encounters', 'PATCH', { status: 'entered_in_error' }, null)).toBe('The removal of a visit');
    expect(refusedEntryLabel('patient_observations', 'PUT', { category: 'vital_signs' })).toBe('A vital sign');
    expect(refusedEntryLabel('patient_observations', 'PATCH', { value_num: 5 }, { category: 'laboratory' })).toBe(
      'A change to a lab result',
    );
    // A kind this build doesn't know, or another table: the table's own words are used.
    expect(refusedEntryLabel('patient_list_items', 'PUT', { kind: 'new_kind' })).toBeUndefined();
    expect(refusedEntryLabel('notes', 'PATCH', {})).toBeUndefined();
  });
});
