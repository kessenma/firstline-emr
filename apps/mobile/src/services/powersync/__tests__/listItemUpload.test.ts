// Pure parts of the list-item upload: request building and the answer rules (Q49).
import {
  buildListItemRequest,
  classifyListItemResponse,
  MAX_NOT_FOUND_RETRIES,
  uploadListItemChange,
  type ListItemUploadDeps,
} from '../listItemUpload';
import { UploadRefusedError } from '../uploadOutcome';
import { UploadRetryError } from '../uploadRoutes';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const ITEM = '22222222-2222-4222-8222-222222222222';

/** What PowerSync puts in opData for a local INSERT (every non-null column). */
const insertOpData = {
  patient_id: PATIENT,
  kind: 'medication',
  text: 'Made-up medicine 5 mg',
  status: 'active',
  dose_text: '1 tablet daily',
  start_date: '2026-12-01',
  source: 'clinician',
  created_at: '2026-12-13T10:00:00.000Z',
  updated_at: '2026-12-13T10:00:00.000Z',
};

describe('buildListItemRequest', () => {
  it('PUT → POST /patient/{id}/list-items with one item carrying the client id', () => {
    const plan = buildListItemRequest('PUT', ITEM, insertOpData, null);
    expect(plan).toEqual({
      kind: 'request',
      patientId: PATIENT,
      request: {
        method: 'POST',
        path: `/patient/${PATIENT}/list-items`,
        body: {
          items: [
            {
              id: ITEM,
              kind: 'medication',
              text: 'Made-up medicine 5 mg',
              status: 'active',
              doseText: '1 tablet daily',
              startDate: '2026-12-01',
            },
          ],
        },
      },
    });
  });

  it('never sends patientId, source, timestamps or recorded-by fields', () => {
    const plan = buildListItemRequest(
      'PUT',
      ITEM,
      { ...insertOpData, recorded_by_id: 'u1', recorded_by_name: 'Someone' },
      null,
    );
    if (plan.kind !== 'request') throw new Error('expected a request');
    const item = (plan.request.body as { items: Record<string, unknown>[] }).items[0];
    for (const key of ['patientId', 'patient_id', 'source', 'createdAt', 'updatedAt', 'recordedById', 'recordedByName']) {
      expect(item).not.toHaveProperty(key);
    }
  });

  it('keeps a code set on web and trims date-times to dates', () => {
    const plan = buildListItemRequest(
      'PUT',
      ITEM,
      {
        patient_id: PATIENT,
        kind: 'problem',
        text: 'Made-up problem',
        code_system: 'http://hl7.org/fhir/sid/icd-10-cm',
        code: 'Z00.0',
        start_date: '2026-11-02T00:00:00.000Z',
      },
      null,
    );
    if (plan.kind !== 'request') throw new Error('expected a request');
    expect((plan.request.body as { items: unknown[] }).items[0]).toEqual({
      id: ITEM,
      kind: 'problem',
      text: 'Made-up problem',
      codeSystem: 'http://hl7.org/fhir/sid/icd-10-cm',
      code: 'Z00.0',
      startDate: '2026-11-02',
    });
  });

  it('PATCH sends only the changed fields, with patient_id from the local row', () => {
    const plan = buildListItemRequest(
      'PATCH',
      ITEM,
      { dose_text: '2 tablets daily', updated_at: '2026-12-13T11:00:00.000Z' },
      { patient_id: PATIENT },
    );
    expect(plan).toEqual({
      kind: 'request',
      patientId: PATIENT,
      request: {
        method: 'PATCH',
        path: `/patient/${PATIENT}/list-items/${ITEM}`,
        body: { doseText: '2 tablets daily' },
      },
    });
  });

  it('PATCH that clears a field sends null', () => {
    const plan = buildListItemRequest('PATCH', ITEM, { end_date: null }, { patient_id: PATIENT });
    if (plan.kind !== 'request') throw new Error('expected a request');
    expect(plan.request.body).toEqual({ endDate: null });
  });

  it('remove is a PATCH to status entered_in_error', () => {
    const plan = buildListItemRequest(
      'PATCH',
      ITEM,
      { status: 'entered_in_error', updated_at: '2026-12-13T11:00:00.000Z' },
      { patient_id: PATIENT },
    );
    if (plan.kind !== 'request') throw new Error('expected a request');
    expect(plan.request.body).toEqual({ status: 'entered_in_error' });
  });

  it('skips DELETE, a PATCH with nothing the route accepts, and rows without a patient', () => {
    expect(buildListItemRequest('DELETE', ITEM, null, null).kind).toBe('skip');
    expect(
      buildListItemRequest('PATCH', ITEM, { updated_at: 'x', source: 'patient' }, { patient_id: PATIENT }).kind,
    ).toBe('skip');
    expect(buildListItemRequest('PATCH', ITEM, { text: 'x' }, null).kind).toBe('skip');
    expect(buildListItemRequest('PUT', ITEM, { kind: 'problem', text: 'x' }, null).kind).toBe('skip');
    expect(
      buildListItemRequest('PUT', ITEM, { ...insertOpData, status: 'entered_in_error' }, null).kind,
    ).toBe('skip');
  });
});

describe('classifyListItemResponse', () => {
  const settled = { patientPending: false, attempt: 1 };
  it.each([
    [200, 'done'],
    [201, 'done'],
    [400, 'drop'],
    [403, 'drop'],
    [409, 'drop'],
    [401, 'retry'],
    [429, 'retry'],
    [500, 'retry'],
    [503, 'retry'],
  ])('%i → %s', (status, outcome) => {
    expect(classifyListItemResponse(status, settled)).toBe(outcome);
  });

  it('retries a 404 only while the patient is still uploading, within the budget', () => {
    expect(classifyListItemResponse(404, { patientPending: true, attempt: 1 })).toBe('retry');
    expect(
      classifyListItemResponse(404, { patientPending: true, attempt: MAX_NOT_FOUND_RETRIES }),
    ).toBe('retry');
    expect(
      classifyListItemResponse(404, { patientPending: true, attempt: MAX_NOT_FOUND_RETRIES + 1 }),
    ).toBe('drop');
    expect(classifyListItemResponse(404, { patientPending: false, attempt: 1 })).toBe('drop');
  });
});

describe('uploadListItemChange', () => {
  function deps(status: number | Error, overrides: Partial<ListItemUploadDeps> = {}) {
    const calls: { url: string; method: string; body: unknown }[] = [];
    const logs: string[] = [];
    const d: ListItemUploadDeps = {
      fetch: async (url, init) => {
        calls.push({ url, method: init.method, body: JSON.parse(init.body) });
        if (status instanceof Error) throw status;
        return { ok: status < 300, status, json: async () => ({ error: 'Made-up refusal' }) };
      },
      apiUrl: path => `http://server.test/api${path}`,
      headers: { Authorization: 'Bearer t' },
      loadLocalRow: async () => ({ patient_id: PATIENT }),
      isPatientPending: () => false,
      notFoundAttempts: new Map(),
      log: {
        log: (...a: unknown[]) => logs.push(a.map(String).join(' ')),
        warn: (...a: unknown[]) => logs.push(a.map(String).join(' ')),
      },
      ...overrides,
    };
    return { d, calls, logs };
  }

  it('posts a create and reports done', async () => {
    const { d, calls } = deps(201);
    await expect(
      uploadListItemChange({ op: 'PUT', id: ITEM, opData: insertOpData }, d),
    ).resolves.toBe('done');
    expect(calls).toEqual([
      expect.objectContaining({ url: `http://server.test/api/patient/${PATIENT}/list-items`, method: 'POST' }),
    ]);
  });

  it('throws UploadRefusedError for a refused change, with the server sentence, and logs no item text', async () => {
    for (const status of [400, 409]) {
      const { d, logs } = deps(status);
      const refusal = await uploadListItemChange({ op: 'PUT', id: ITEM, opData: insertOpData }, d).catch(e => e);
      expect(refusal).toBeInstanceOf(UploadRefusedError);
      expect(refusal).toMatchObject({ status, serverMessage: 'Made-up refusal' });
      expect(logs.join('\n')).toContain(String(status));
      expect(logs.join('\n')).not.toContain('Made-up refusal');
      expect(logs.join('\n')).not.toContain('Made-up medicine');
      expect(logs.join('\n')).not.toContain('1 tablet daily');
    }
  });

  it('throws UploadRetryError on network errors and 5xx', async () => {
    await expect(
      uploadListItemChange({ op: 'PUT', id: ITEM, opData: insertOpData }, deps(new Error('offline')).d),
    ).rejects.toBeInstanceOf(UploadRetryError);
    await expect(
      uploadListItemChange({ op: 'PUT', id: ITEM, opData: insertOpData }, deps(502).d),
    ).rejects.toBeInstanceOf(UploadRetryError);
  });

  it('stops retrying a 404 after the budget, counted per CRUD entry', async () => {
    const { d } = deps(404, { isPatientPending: () => true });
    const change = { op: 'PUT', id: ITEM, opData: insertOpData, clientId: 7 };
    for (let i = 0; i < MAX_NOT_FOUND_RETRIES; i++) {
      await expect(uploadListItemChange(change, d)).rejects.toBeInstanceOf(UploadRetryError);
    }
    await expect(uploadListItemChange(change, d)).rejects.toBeInstanceOf(UploadRefusedError);
    expect(d.notFoundAttempts.size).toBe(0);
  });

  it('reads the local row only for PATCH, and retries when it cannot', async () => {
    const loadLocalRow = jest.fn(async () => {
      throw new Error('db closed');
    });
    const { d, calls } = deps(200, { loadLocalRow });
    await uploadListItemChange({ op: 'PUT', id: ITEM, opData: insertOpData }, d);
    expect(loadLocalRow).not.toHaveBeenCalled();
    await expect(
      uploadListItemChange({ op: 'PATCH', id: ITEM, opData: { note: 'x' } }, d),
    ).rejects.toBeInstanceOf(UploadRetryError);
    expect(calls).toHaveLength(1);
  });

  it('skips DELETE without a request', async () => {
    const { d, calls } = deps(200);
    await expect(uploadListItemChange({ op: 'DELETE', id: ITEM }, d)).resolves.toBe('skip');
    expect(calls).toHaveLength(0);
  });
});
