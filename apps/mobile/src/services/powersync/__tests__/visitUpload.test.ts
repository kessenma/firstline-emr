// Visit and vitals upload rules (visitUpload.ts): CRUD entries → requests for the visit routes,
// what each answer means, and the fallback to the day's visit when a vital's visit isn't on the
// server. Bodies are checked with the shared validators the routes use.
import {
  validateCreateEncounter,
  validateCreateObservations,
  validateUpdateEncounter,
  validateUpdateObservation,
} from '@firstline/shared/visits';
import { UploadRefusedError } from '../uploadOutcome';
import { UploadRetryError } from '../uploadRoutes';
import {
  MAX_VISIT_NOT_FOUND_RETRIES,
  buildEncounterRequest,
  buildObservationRequest,
  classifyVisitResponse,
  componentsOrNull,
  localDayOf,
  numberOrNull,
  uploadVisitChange,
  type VisitUploadDeps,
} from '../visitUpload';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const VISIT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const VITAL = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const NOW = new Date(2026, 11, 13, 10, 0);

const visitInsert = {
  patient_id: PATIENT,
  class: 'AMB',
  status: 'in_progress',
  start_at: NOW.toISOString(),
  source: 'clinician',
  created_at: NOW.toISOString(),
  updated_at: NOW.toISOString(),
};

const tempInsert = {
  patient_id: PATIENT,
  encounter_id: VISIT,
  category: 'vital_signs',
  code_system: 'http://loinc.org',
  code: '8310-5',
  code_display: 'Body temperature',
  text: 'Temperature',
  value_num: 36.8,
  unit: 'Cel',
  effective_at: NOW.toISOString(),
  status: 'final',
  source: 'clinician',
  created_at: NOW.toISOString(),
  updated_at: NOW.toISOString(),
};

describe('values as PowerSync stores them', () => {
  it('reads REAL or numeric text, and components from JSON text', () => {
    expect(numberOrNull('36.80')).toBe(36.8);
    expect(numberOrNull(36.8)).toBe(36.8);
    expect(numberOrNull('')).toBeNull();
    expect(componentsOrNull('[{"code":"8480-6","value":"128","unit":"mm[Hg]"}]')).toEqual([
      { code: '8480-6', value: 128, unit: 'mm[Hg]' },
    ]);
    expect(componentsOrNull('')).toBeNull();
  });

  it('gives the local day and offset of the reading', () => {
    const day = localDayOf(NOW.toISOString(), new Date());
    expect(day.localDate).toBe('2026-12-13');
    expect(day.utcOffsetMinutes).toBe(-NOW.getTimezoneOffset() || 0);
  });
});

describe('buildEncounterRequest', () => {
  it('POSTs a visit made on the phone with its client id', () => {
    const plan = buildEncounterRequest('PUT', VISIT, visitInsert, null);
    expect(plan).toEqual({
      kind: 'request',
      patientId: PATIENT,
      request: {
        method: 'POST',
        path: `/patient/${PATIENT}/encounters`,
        body: { id: VISIT, class: 'AMB', status: 'in_progress', startAt: NOW.toISOString() },
      },
    });
    if (plan.kind === 'request') expect(validateCreateEncounter(plan.request.body).ok).toBe(true);
  });

  it('PATCHes changed fields with the patient from the local row', () => {
    const plan = buildEncounterRequest('PATCH', VISIT, { reason_text: 'Fever', updated_at: 'x' }, { patient_id: PATIENT });
    expect(plan).toMatchObject({ kind: 'request', request: { method: 'PATCH', path: `/patient/${PATIENT}/encounters/${VISIT}`, body: { reasonText: 'Fever' } } });
    if (plan.kind === 'request') expect(validateUpdateEncounter(plan.request.body).ok).toBe(true);
  });

  it('skips deletes, updates of nothing and rows it can\'t place', () => {
    expect(buildEncounterRequest('DELETE', VISIT, null, null).kind).toBe('skip');
    expect(buildEncounterRequest('PATCH', VISIT, { updated_at: 'x' }, { patient_id: PATIENT }).kind).toBe('skip');
    expect(buildEncounterRequest('PATCH', VISIT, { note: 'x' }, null).kind).toBe('skip');
    expect(buildEncounterRequest('PUT', VISIT, { ...visitInsert, patient_id: null }, null).kind).toBe('skip');
  });
});

describe('buildObservationRequest', () => {
  it('POSTs one item with its visit, the local date and the UTC offset (Q73)', () => {
    const plan = buildObservationRequest('PUT', VITAL, tempInsert, null, NOW);
    if (plan.kind !== 'request') throw new Error(plan.reason);
    expect(plan.request.method).toBe('POST');
    expect(plan.request.path).toBe(`/patient/${PATIENT}/observations`);
    expect(plan.request.body).toEqual({
      items: [
        {
          id: VITAL,
          encounterId: VISIT,
          category: 'vital_signs',
          codeSystem: 'http://loinc.org',
          code: '8310-5',
          codeDisplay: 'Body temperature',
          text: 'Temperature',
          valueNum: 36.8,
          unit: 'Cel',
          effectiveAt: NOW.toISOString(),
        },
      ],
      localDate: '2026-12-13',
      utcOffsetMinutes: -NOW.getTimezoneOffset() || 0,
    });
    expect(validateCreateObservations(plan.request.body).ok).toBe(true);
  });

  it('sends blood pressure components as an array of numbers', () => {
    const plan = buildObservationRequest(
      'PUT',
      VITAL,
      {
        ...tempInsert,
        code: '85354-9',
        text: 'Blood pressure',
        value_num: null,
        unit: null,
        components: '[{"code":"8480-6","value":128,"unit":"mm[Hg]"},{"code":"8462-4","value":82,"unit":"mm[Hg]"}]',
      },
      null,
      NOW,
    );
    if (plan.kind !== 'request') throw new Error(plan.reason);
    const item = (plan.request.body!.items as Record<string, unknown>[])[0];
    expect(item.components).toEqual([
      { code: '8480-6', value: 128, unit: 'mm[Hg]' },
      { code: '8462-4', value: 82, unit: 'mm[Hg]' },
    ]);
    expect(item.valueNum).toBeUndefined();
    expect(validateCreateObservations(plan.request.body).ok).toBe(true);
  });

  it('PATCHes a changed value (numeric text becomes a number)', () => {
    const plan = buildObservationRequest('PATCH', VITAL, { value_num: '37.2', unit: 'Cel', updated_at: 'x' }, { patient_id: PATIENT });
    expect(plan).toMatchObject({
      kind: 'request',
      request: { method: 'PATCH', path: `/patient/${PATIENT}/observations/${VITAL}`, body: { valueNum: 37.2, unit: 'Cel' } },
    });
    if (plan.kind === 'request') expect(validateUpdateObservation(plan.request.body).ok).toBe(true);
  });

  it('turns a remove into the route\'s DELETE', () => {
    expect(buildObservationRequest('PATCH', VITAL, { status: 'entered_in_error', updated_at: 'x' }, { patient_id: PATIENT })).toEqual({
      kind: 'request',
      patientId: PATIENT,
      request: { method: 'DELETE', path: `/patient/${PATIENT}/observations/${VITAL}` },
    });
  });

  it('skips deletes, a row inserted removed, and updates of nothing', () => {
    expect(buildObservationRequest('DELETE', VITAL, null, null).kind).toBe('skip');
    expect(buildObservationRequest('PUT', VITAL, { ...tempInsert, status: 'entered_in_error' }, null).kind).toBe('skip');
    expect(buildObservationRequest('PATCH', VITAL, { updated_at: 'x', encounter_id: VISIT }, { patient_id: PATIENT }).kind).toBe('skip');
  });
});

describe('classifyVisitResponse (Q49)', () => {
  const ctx = { patientPending: false, attempt: 1 };
  it('retries 401/408/429/5xx, drops 400/409, retries 404 only while the patient uploads', () => {
    expect(classifyVisitResponse(201, ctx)).toBe('done');
    for (const s of [401, 408, 429, 500, 503]) expect(classifyVisitResponse(s, ctx)).toBe('retry');
    for (const s of [400, 403, 409, 422]) expect(classifyVisitResponse(s, ctx)).toBe('drop');
    expect(classifyVisitResponse(404, ctx)).toBe('drop');
    expect(classifyVisitResponse(404, { patientPending: true, attempt: 1 })).toBe('retry');
    expect(classifyVisitResponse(404, { patientPending: true, attempt: MAX_VISIT_NOT_FOUND_RETRIES + 1 })).toBe('drop');
  });
});

describe('uploadVisitChange', () => {
  function deps(answers: { status: number; body?: unknown }[] | 'network') {
    const calls: { url: string; method: string; body: any }[] = [];
    const log = { log: jest.fn(), warn: jest.fn() };
    const d: VisitUploadDeps = {
      fetch: async (url, init) => {
        calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined });
        if (answers === 'network') throw new TypeError('Network request failed');
        const a = answers.shift() ?? { status: 500 };
        return { ok: a.status < 300, status: a.status, json: async () => a.body ?? {} };
      },
      apiUrl: (p) => `http://server.test/api${p}`,
      headers: { Authorization: 'Bearer t' },
      loadLocalRow: async () => ({ patient_id: PATIENT }),
      isPatientPending: () => false,
      notFoundAttempts: new Map(),
      now: () => NOW,
      log,
    };
    return { d, calls, log };
  }

  it('sends a vital again without its visit when the server doesn\'t have that visit', async () => {
    const { d, calls } = deps([{ status: 409, body: { error: 'x', code: 'encounter_not_found' } }, { status: 201 }]);
    await expect(uploadVisitChange('patient_observations', { op: 'PUT', id: VITAL, opData: tempInsert }, d)).resolves.toBe('done');
    expect(calls).toHaveLength(2);
    expect(calls[0].body.items[0].encounterId).toBe(VISIT);
    expect(calls[1].body.items[0].encounterId).toBeUndefined();
    expect(calls[1].body.localDate).toBe('2026-12-13');
  });

  it('throws UploadRefusedError for other refusals (409 for a removed visit, 400), without a second request', async () => {
    // The 409's body is read once to look for its code; the sentence must still be there.
    const a = deps([{ status: 409, body: { error: 'That visit was removed', code: 'encounter_removed' } }]);
    const refusal = await uploadVisitChange('patient_observations', { op: 'PUT', id: VITAL, opData: tempInsert }, a.d).catch(e => e);
    expect(refusal).toBeInstanceOf(UploadRefusedError);
    expect(refusal).toMatchObject({ status: 409, serverMessage: 'That visit was removed' });
    expect(a.calls).toHaveLength(1);
    const b = deps([{ status: 400 }]);
    await expect(
      uploadVisitChange('patient_encounters', { op: 'PUT', id: VISIT, opData: visitInsert }, b.d),
    ).rejects.toMatchObject({ name: 'UploadRefusedError', status: 400, serverMessage: 'The server refused it (400).' });
  });

  it('throws UploadRetryError on network errors and 5xx, so the batch stays queued', async () => {
    await expect(
      uploadVisitChange('patient_encounters', { op: 'PUT', id: VISIT, opData: visitInsert }, deps('network').d),
    ).rejects.toBeInstanceOf(UploadRetryError);
    await expect(
      uploadVisitChange('patient_observations', { op: 'PUT', id: VITAL, opData: tempInsert }, deps([{ status: 503 }]).d),
    ).rejects.toBeInstanceOf(UploadRetryError);
  });

  it('never logs values, only ids and statuses', async () => {
    const { d, log } = deps([{ status: 400, body: { error: 'Temperature 36.8 bad' } }]);
    await uploadVisitChange('patient_observations', { op: 'PUT', id: VITAL, opData: tempInsert }, d).catch(() => undefined);
    const lines = [...log.log.mock.calls, ...log.warn.mock.calls].flat().join('\n');
    expect(lines).toContain(VITAL);
    expect(lines).not.toMatch(/36\.8|Temperature/);
  });

  it('reports a removed visit with the removedAt the server answered, or a refusal (Q95)', async () => {
    const removedAt = '2026-12-13T15:00:00.000Z';
    const remove = { op: 'PATCH', id: VISIT, opData: { status: 'entered_in_error', updated_at: NOW.toISOString() } };
    const ok = deps([{ status: 200, body: { encounter: { id: VISIT, status: 'entered_in_error', removedAt } } }]);
    ok.d.onVisitRemoved = jest.fn();
    ok.d.onVisitRemovalRefused = jest.fn();
    await expect(uploadVisitChange('patient_encounters', remove, ok.d)).resolves.toBe('done');
    expect(ok.calls[0]).toMatchObject({ method: 'PATCH', body: { status: 'entered_in_error' } });
    expect(ok.d.onVisitRemoved).toHaveBeenCalledWith(VISIT, removedAt);
    expect(ok.d.onVisitRemovalRefused).not.toHaveBeenCalled();

    // An older server without removedAt: still reported, with null (no undo then)
    const old = deps([{ status: 200, body: { encounter: { id: VISIT } } }]);
    old.d.onVisitRemoved = jest.fn();
    await uploadVisitChange('patient_encounters', remove, old.d);
    expect(old.d.onVisitRemoved).toHaveBeenCalledWith(VISIT, null);

    const refused = deps([{ status: 403 }]);
    refused.d.onVisitRemoved = jest.fn();
    refused.d.onVisitRemovalRefused = jest.fn();
    await expect(uploadVisitChange('patient_encounters', remove, refused.d)).rejects.toBeInstanceOf(UploadRefusedError);
    expect(refused.d.onVisitRemovalRefused).toHaveBeenCalledWith(VISIT);
    expect(refused.d.onVisitRemoved).not.toHaveBeenCalled();

    // Other visit edits say nothing
    const edit = deps([{ status: 200, body: { encounter: { id: VISIT } } }]);
    edit.d.onVisitRemoved = jest.fn();
    await uploadVisitChange('patient_encounters', { op: 'PATCH', id: VISIT, opData: { status: 'finished' } }, edit.d);
    expect(edit.d.onVisitRemoved).not.toHaveBeenCalled();
  });

  it('reports a removed reading with the removedAt of the DELETE answer, or a refusal (Q108)', async () => {
    const removedAt = '2026-12-13T15:00:00.000Z';
    const remove = { op: 'PATCH', id: VITAL, opData: { status: 'entered_in_error', updated_at: NOW.toISOString() } };
    const ok = deps([{ status: 200, body: { observation: { id: VITAL, status: 'entered_in_error', removedAt } } }]);
    ok.d.onReadingRemoved = jest.fn();
    ok.d.onReadingRemovalRefused = jest.fn();
    ok.d.onVisitRemoved = jest.fn();
    await expect(uploadVisitChange('patient_observations', remove, ok.d)).resolves.toBe('done');
    expect(ok.calls[0]).toMatchObject({ method: 'DELETE' });
    expect(ok.d.onReadingRemoved).toHaveBeenCalledWith(VITAL, removedAt);
    expect(ok.d.onReadingRemovalRefused).not.toHaveBeenCalled();
    expect(ok.d.onVisitRemoved).not.toHaveBeenCalled();

    const refused = deps([{ status: 403 }]);
    refused.d.onReadingRemoved = jest.fn();
    refused.d.onReadingRemovalRefused = jest.fn();
    await expect(uploadVisitChange('patient_observations', remove, refused.d)).rejects.toBeInstanceOf(UploadRefusedError);
    expect(refused.d.onReadingRemovalRefused).toHaveBeenCalledWith(VITAL);
    expect(refused.d.onReadingRemoved).not.toHaveBeenCalled();

    // Other reading edits say nothing
    const edit = deps([{ status: 200, body: { observation: { id: VITAL } } }]);
    edit.d.onReadingRemoved = jest.fn();
    await uploadVisitChange('patient_observations', { op: 'PATCH', id: VITAL, opData: { value_num: 37 } }, edit.d);
    expect(edit.d.onReadingRemoved).not.toHaveBeenCalled();
  });
});
