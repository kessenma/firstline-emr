// Upload of the anesthesia record's tables (anesthesiaUpload.ts): which request each local write
// becomes, what each answer means, and that a refusal is kept on the phone, never dropped and
// never retried in a loop (docs/features/anesthesia/contract.md, "Uploads" and "Errors").
import { ANESTHESIA_TABLES } from '@firstline/shared/anesthesia';
import {
  ANESTHESIA_UPLOAD_TABLES,
  MAX_ANESTHESIA_NOT_FOUND_RETRIES,
  buildAnesthesiaRequest,
  classifyAnesthesiaResponse,
  isAnesthesiaUploadTable,
  uploadAnesthesiaChange,
  type AnesthesiaUploadDeps,
  type HeldAnesthesiaChange,
} from '../anesthesiaUpload';
import { UploadRetryError } from '../uploadRoutes';

const CASE = 'case-1';
const PATIENT = 'patient-1';
const DEVICE = 'device-1';

const doseRow = {
  case_id: CASE,
  patient_id: PATIENT,
  happened_at: '2026-03-03T14:05:00.000Z',
  entered_at: '2026-03-03T14:05:10.000Z',
  author_id: 'user-1',
  author_name: 'Dr Test',
  device_id: DEVICE,
  drug: 'Ketamine',
  dose: 7,
  unit: 'mg',
  status: 'final',
};

function answer(status: number, body?: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function setup(over: Partial<AnesthesiaUploadDeps> = {}) {
  const held: HeldAnesthesiaChange[] = [];
  const fetch = jest.fn(async () => answer(201, {}));
  const deps: AnesthesiaUploadDeps = {
    fetch,
    apiUrl: (p) => `https://server.test/api${p}`,
    headers: { Authorization: 'Bearer t' },
    deviceId: async () => DEVICE,
    loadLocalRow: async () => null,
    isParentPending: () => false,
    notFoundAttempts: new Map(),
    hold: async (change) => {
      held.push(change);
    },
    log: { log: jest.fn(), warn: jest.fn() },
    ...over,
  };
  return { deps, fetch: deps.fetch as jest.Mock, held };
}

describe('which tables the phone uploads', () => {
  test('the case, the eight entry tables and round 2’s two; never the organization’s lists or a mission’s settings', () => {
    expect([...ANESTHESIA_UPLOAD_TABLES].sort()).toEqual([
      'anesthesia_assessments', 'case_checklist', 'case_controlled_drugs', 'case_doses', 'case_events',
      'case_fluids', 'case_handoffs', 'case_infusion_steps', 'case_readings', 'case_staff', 'surgical_cases',
    ]);
    // The case comes first: its entries are sent after it.
    expect(ANESTHESIA_UPLOAD_TABLES[0]).toBe('surgical_cases');
    for (const table of [
      'case_templates', 'drug_list', 'la_limit_tables', 'patients',
      'anesthesia_requests', 'mission_anesthesia_settings', 'mission_drug_sheet_rows',
    ]) {
      expect(isAnesthesiaUploadTable(table)).toBe(false);
    }
  });
});

describe('the request for a local write', () => {
  test('a new case and a new entry are POSTed as they are, with their id', () => {
    const c = buildAnesthesiaRequest(ANESTHESIA_TABLES.CASES, 'PUT', CASE, { patient_id: PATIENT, operation: 'Tibial nail' }, null, DEVICE);
    expect(c).toEqual({
      kind: 'request',
      caseId: CASE,
      patientId: PATIENT,
      request: { method: 'POST', path: '/anesthesia/cases', body: { patient_id: PATIENT, operation: 'Tibial nail', id: CASE } },
    });
    const d = buildAnesthesiaRequest(ANESTHESIA_TABLES.DOSES, 'PUT', 'dose-1', doseRow, null, DEVICE);
    expect(d).toMatchObject({ kind: 'request', caseId: CASE, patientId: PATIENT, request: { method: 'POST', path: '/anesthesia/doses' } });
    if (d.kind !== 'request') throw new Error('expected a request');
    expect(d.request.body).toEqual({ ...doseRow, id: 'dose-1' });
  });

  test('each entry table goes to its own route', () => {
    const paths = (['case_staff', 'case_events', 'case_doses', 'case_fluids', 'case_readings', 'case_checklist', 'case_controlled_drugs'] as const).map((t) => {
      const plan = buildAnesthesiaRequest(t, 'PUT', 'x', { case_id: CASE }, null, DEVICE);
      return plan.kind === 'request' ? plan.request.path : null;
    });
    expect(paths).toEqual([
      '/anesthesia/staff', '/anesthesia/events', '/anesthesia/doses', '/anesthesia/fluids', '/anesthesia/readings',
      '/anesthesia/checklist', '/anesthesia/controlled-drugs',
    ]);
  });

  test('a strike sends only the strike; any other edit of an entry is not sent', () => {
    const strike = buildAnesthesiaRequest(
      ANESTHESIA_TABLES.DOSES, 'PATCH', 'dose-1',
      { status: 'entered_in_error', struck_at: '2026-03-03T14:20:00.000Z', struck_by_name: 'Dr Test' },
      { ...doseRow, status: 'entered_in_error' }, DEVICE,
    );
    expect(strike).toMatchObject({
      kind: 'request',
      caseId: CASE,
      request: {
        method: 'PATCH',
        path: '/anesthesia/doses/dose-1',
        body: { status: 'entered_in_error', struck_at: '2026-03-03T14:20:00.000Z', struck_by_name: 'Dr Test' },
      },
    });
    expect(buildAnesthesiaRequest(ANESTHESIA_TABLES.DOSES, 'PATCH', 'dose-1', { dose: 70 }, doseRow, DEVICE)).toEqual({
      kind: 'skip',
      reason: 'an entry is never edited, only struck',
    });
  });

  test('a staff row takes its end time', () => {
    const plan = buildAnesthesiaRequest(ANESTHESIA_TABLES.STAFF, 'PATCH', 'staff-1', { until_at: '2026-03-03T14:40:00.000Z' }, { case_id: CASE }, DEVICE);
    expect(plan).toMatchObject({ request: { method: 'PATCH', path: '/anesthesia/staff/staff-1', body: { until_at: '2026-03-03T14:40:00.000Z' } } });
  });

  test('a signature goes as a change of the case, with its time', () => {
    const plan = buildAnesthesiaRequest(
      ANESTHESIA_TABLES.CASES, 'PATCH', CASE,
      { status: 'signed' },
      { patient_id: PATIENT, status: 'signed', signed_at: '2026-03-03T15:00:00.000Z', signed_by_name: 'Dr Test' },
      DEVICE,
    );
    expect(plan).toMatchObject({
      kind: 'request',
      patientId: PATIENT,
      request: {
        method: 'PATCH',
        path: `/anesthesia/cases/${CASE}`,
        body: { status: 'signed', signed_at: '2026-03-03T15:00:00.000Z', signed_by_name: 'Dr Test' },
      },
    });
  });

  test('who is charting: the four columns go together, with the device that sends them', () => {
    const local = {
      patient_id: PATIENT,
      charting_user_id: 'user-2',
      charting_user_name: 'Dr Other',
      charting_device_id: 'device-2',
      charting_since: '2026-03-03T14:30:00.000Z',
    };
    const plan = buildAnesthesiaRequest(ANESTHESIA_TABLES.CASES, 'PATCH', CASE, { charting_device_id: 'device-2' }, local, 'device-2');
    if (plan.kind !== 'request') throw new Error('expected a request');
    expect(plan.request.body).toEqual({
      charting_user_id: 'user-2',
      charting_user_name: 'Dr Other',
      charting_device_id: 'device-2',
      charting_since: '2026-03-03T14:30:00.000Z',
      device_id: 'device-2',
    });
  });

  test('a change of a column a case may not change is not sent', () => {
    expect(buildAnesthesiaRequest(ANESTHESIA_TABLES.CASES, 'PATCH', CASE, { operation: 'Other' }, {}, DEVICE)).toEqual({
      kind: 'skip',
      reason: 'update changes no field a case may change',
    });
  });

  test('a delete is never sent', () => {
    for (const table of ANESTHESIA_UPLOAD_TABLES) {
      expect(buildAnesthesiaRequest(table, 'DELETE', 'x', null, null, DEVICE).kind).toBe('skip');
    }
  });
});

describe('a drip and a handoff upload like a dose', () => {
  // A test value, not a regimen.
  const stepRow = {
    case_id: CASE,
    patient_id: PATIENT,
    happened_at: '2026-03-03T14:05:00.000Z',
    entered_at: '2026-03-03T14:05:10.000Z',
    author_id: 'user-1',
    author_name: 'Dr Test',
    device_id: DEVICE,
    infusion_id: 'drip-1',
    step: 'start',
    drug: 'Test drug',
    rate: 0.0125,
    rate_unit: 'mcg/kg/min',
    status: 'final',
  };

  test('each goes to its own route, as it is, with its id: the rate and its unit are not touched', () => {
    expect(buildAnesthesiaRequest('case_infusion_steps', 'PUT', 'drip-1', stepRow, null, DEVICE)).toEqual({
      kind: 'request',
      request: { method: 'POST', path: '/anesthesia/infusion-steps', body: { ...stepRow, id: 'drip-1' } },
      caseId: CASE,
      patientId: PATIENT,
    });
    const handoff = buildAnesthesiaRequest('case_handoffs', 'PUT', 'ho-1', { case_id: CASE, patient_id: PATIENT, went_to: 'ward', went_to_label: 'Ward' }, null, DEVICE);
    expect(handoff).toMatchObject({ kind: 'request', request: { method: 'POST', path: '/anesthesia/handoffs' } });
  });

  test('a strike sends only the strike; a delete is never sent', () => {
    const strike = buildAnesthesiaRequest(
      'case_infusion_steps', 'PATCH', 'drip-1',
      { status: 'entered_in_error', struck_at: '2026-03-03T14:40:00.000Z', struck_by_name: 'Dr Test' },
      { case_id: CASE, patient_id: PATIENT }, DEVICE,
    );
    expect(strike).toMatchObject({
      kind: 'request',
      request: { method: 'PATCH', path: '/anesthesia/infusion-steps/drip-1', body: { status: 'entered_in_error' } },
    });
    // An edit of a rate is not a thing the record has: only a new entry changes a rate.
    expect(buildAnesthesiaRequest('case_infusion_steps', 'PATCH', 'drip-1', { rate: 9 }, { case_id: CASE }, DEVICE).kind).toBe('skip');
    expect(buildAnesthesiaRequest('case_infusion_steps', 'DELETE', 'drip-1', undefined, null, DEVICE).kind).toBe('skip');
    expect(buildAnesthesiaRequest('case_handoffs', 'DELETE', 'ho-1', undefined, null, DEVICE).kind).toBe('skip');
  });

  test('a refused step is kept on the phone as a dose is: once, with the server’s code, nothing retried', async () => {
    const { deps, fetch, held } = setup({
      fetch: jest.fn(async () => answer(403, { error: 'The anesthesia record is switched off.', code: 'feature_off' })),
    });
    await expect(uploadAnesthesiaChange('case_infusion_steps', { op: 'PUT', id: 'drip-1', opData: stepRow }, deps)).resolves.toBe('held');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(held).toEqual([
      {
        table: 'case_infusion_steps',
        rowId: 'drip-1',
        caseId: CASE,
        patientId: PATIENT,
        op: 'PUT',
        data: { ...stepRow, id: 'drip-1' },
        code: 'feature_off',
        message: 'The anesthesia record is switched off.',
        status: 403,
      },
    ]);
  });

  test('started offline with its case: a step the server has no case for yet is tried again, not dropped', async () => {
    const { deps, held } = setup({ fetch: jest.fn(async () => answer(404, { error: 'No such case.', code: 'not_found' })), isParentPending: () => true });
    await expect(uploadAnesthesiaChange('case_infusion_steps', { op: 'PUT', id: 'drip-1', opData: stepRow, clientId: 4 }, deps)).rejects.toBeInstanceOf(UploadRetryError);
    expect(held).toEqual([]);
  });

  test('server trouble: thrown as a retry, nothing held', async () => {
    const { deps, held } = setup({ fetch: jest.fn(async () => answer(503, {})) });
    await expect(uploadAnesthesiaChange('case_handoffs', { op: 'PUT', id: 'ho-1', opData: { case_id: CASE, patient_id: PATIENT, went_to: 'ward' } }, deps)).rejects.toBeInstanceOf(UploadRetryError);
    expect(held).toEqual([]);
  });
});

describe('what an answer means', () => {
  const ctx = { parentPending: false, attempt: 1 };
  test('stored', () => {
    expect(classifyAnesthesiaResponse(200, ctx)).toBe('done');
    expect(classifyAnesthesiaResponse(201, ctx)).toBe('done');
  });
  test('try again: sign-in, timeouts, rate limits and server trouble', () => {
    for (const status of [401, 408, 429, 500, 502, 503]) expect(classifyAnesthesiaResponse(status, ctx)).toBe('retry');
  });
  test('refused for good: kept on the phone, not retried', () => {
    for (const status of [400, 403, 409, 422]) expect(classifyAnesthesiaResponse(status, ctx)).toBe('hold');
  });
  test('not found: retried only while the case or patient is uploading in the same batch, and not for ever', () => {
    expect(classifyAnesthesiaResponse(404, { parentPending: false, attempt: 1 })).toBe('hold');
    expect(classifyAnesthesiaResponse(404, { parentPending: true, attempt: MAX_ANESTHESIA_NOT_FOUND_RETRIES })).toBe('retry');
    expect(classifyAnesthesiaResponse(404, { parentPending: true, attempt: MAX_ANESTHESIA_NOT_FOUND_RETRIES + 1 })).toBe('hold');
  });
});

describe('uploading one change', () => {
  test('a new entry is posted once and done', async () => {
    const { deps, fetch, held } = setup();
    await expect(uploadAnesthesiaChange('case_doses', { op: 'PUT', id: 'dose-1', opData: doseRow }, deps)).resolves.toBe('done');
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://server.test/api/anesthesia/doses');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ ...doseRow, id: 'dose-1' });
    expect(held).toEqual([]);
  });

  test('the feature switched off: the entry is kept, with the server’s code, and the batch goes on', async () => {
    const { deps, fetch, held } = setup({
      fetch: jest.fn(async () => answer(403, { error: 'The anesthesia record is switched off.', code: 'feature_off' })),
    });
    await expect(uploadAnesthesiaChange('case_doses', { op: 'PUT', id: 'dose-1', opData: doseRow }, deps)).resolves.toBe('held');
    // One request, no loop: the function returns, so the connector completes the batch.
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(held).toEqual([
      {
        table: 'case_doses',
        rowId: 'dose-1',
        caseId: CASE,
        patientId: PATIENT,
        op: 'PUT',
        data: { ...doseRow, id: 'dose-1' },
        code: 'feature_off',
        message: 'The anesthesia record is switched off.',
        status: 403,
      },
    ]);
  });

  test('a signed case refuses a new entry: kept with the server’s sentence', async () => {
    const sentence = 'This record is signed. A new entry must be marked as an addendum.';
    const { deps, held } = setup({ fetch: jest.fn(async () => answer(409, { error: sentence, code: 'case_signed' })) });
    await expect(uploadAnesthesiaChange('case_events', { op: 'PUT', id: 'e1', opData: { case_id: CASE, patient_id: PATIENT, kind: 'note' } }, deps)).resolves.toBe('held');
    expect(held[0]).toMatchObject({ code: 'case_signed', message: sentence, status: 409, op: 'PUT' });
  });

  test('a refused strike is kept as the strike that was sent', async () => {
    const { deps, held } = setup({
      fetch: jest.fn(async () => answer(409, { error: 'This record is signed.', code: 'case_signed' })),
      loadLocalRow: async () => ({ ...doseRow, status: 'entered_in_error', struck_at: 't', struck_by_name: 'Dr Test' }),
    });
    await uploadAnesthesiaChange('case_doses', { op: 'PATCH', id: 'dose-1', opData: { status: 'entered_in_error', struck_at: 't' } }, deps);
    expect(held[0]).toMatchObject({
      op: 'PATCH',
      rowId: 'dose-1',
      caseId: CASE,
      data: { status: 'entered_in_error', struck_at: 't', struck_by_name: 'Dr Test' },
    });
  });

  test('an answer with no body still holds, under a plain code', async () => {
    const { deps, held } = setup({ fetch: jest.fn(async () => ({ ok: false, status: 400 })) });
    await uploadAnesthesiaChange('case_doses', { op: 'PUT', id: 'dose-1', opData: doseRow }, deps);
    expect(held[0]).toMatchObject({ code: 'refused', message: '' });
  });

  test('server trouble and no network: thrown as a retry, nothing held', async () => {
    for (const fetch of [jest.fn(async () => answer(503)), jest.fn(async () => { throw new Error('offline'); })]) {
      const { deps, held } = setup({ fetch });
      await expect(uploadAnesthesiaChange('case_doses', { op: 'PUT', id: 'dose-1', opData: doseRow }, deps)).rejects.toBeInstanceOf(UploadRetryError);
      expect(held).toEqual([]);
    }
  });

  test('not found while its case is still uploading: retried a few times, then kept', async () => {
    const { deps, held } = setup({ fetch: jest.fn(async () => answer(404, { error: 'No such case.', code: 'not_found' })), isParentPending: () => true });
    const change = { op: 'PUT', id: 'dose-1', opData: doseRow, clientId: 9 };
    for (let i = 0; i < MAX_ANESTHESIA_NOT_FOUND_RETRIES; i += 1) {
      await expect(uploadAnesthesiaChange('case_doses', change, deps)).rejects.toBeInstanceOf(UploadRetryError);
    }
    expect(held).toEqual([]);
    await expect(uploadAnesthesiaChange('case_doses', change, deps)).resolves.toBe('held');
    expect(held[0]).toMatchObject({ code: 'not_found', status: 404 });
    expect(deps.notFoundAttempts.size).toBe(0);
  });

  test('if the refusal can’t be kept, the batch is not completed', async () => {
    const { deps } = setup({
      fetch: jest.fn(async () => answer(403, { code: 'feature_off' })),
      hold: async () => {
        throw new Error('disk full');
      },
    });
    await expect(uploadAnesthesiaChange('case_doses', { op: 'PUT', id: 'dose-1', opData: doseRow }, deps)).rejects.toBeInstanceOf(UploadRetryError);
  });

  test('a delete is skipped without a request', async () => {
    const { deps, fetch } = setup();
    await expect(uploadAnesthesiaChange('case_doses', { op: 'DELETE', id: 'dose-1' }, deps)).resolves.toBe('skip');
    expect(fetch).not.toHaveBeenCalled();
  });

  test('logs carry ids, status and code, never values or the server’s sentence', async () => {
    const { deps } = setup({ fetch: jest.fn(async () => answer(403, { error: 'A sentence with Ketamine in it', code: 'feature_off' })) });
    await uploadAnesthesiaChange('case_doses', { op: 'PUT', id: 'dose-1', opData: doseRow }, deps);
    const lines = [...(deps.log!.log as jest.Mock).mock.calls, ...(deps.log!.warn as jest.Mock).mock.calls].flat().join(' ');
    expect(lines).toContain('feature_off');
    expect(lines).not.toMatch(/Ketamine|Dr Test|sentence/);
  });
});
