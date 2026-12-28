// The upload connector end to end for visits and vitals, without a device: PowerSyncService
// .uploadData runs real CRUD batches against an in-memory stand-in for the visit routes, which
// checks bodies with the shared validators and, like the server, returns the existing row for an
// id it already has. Shows: visit before its vitals, a retried batch makes no duplicates, and a
// vital whose visit the server refused lands in the day's visit.
import {
  validateCreateEncounter,
  validateCreateObservations,
  validateUpdateObservation,
} from '@firstline/shared/visits';
import { PowerSyncService } from '../PowerSyncService';
import { uploadRefusalStore } from '../uploadRefusals';

jest.mock('@powersync/react-native', () => ({
  PowerSyncDatabase: class {},
  SyncStreamConnectionMethod: { WEB_SOCKET: 'web-socket', HTTP: 'http' },
  LogLevels: { trace: 0, debug: 1, info: 2, warn: 3, error: 4 },
}));
jest.mock('../../TokenStorage', () => ({
  TokenStorage: {
    getAuthToken: () => 'test-auth-token',
    getPowerSyncToken: () => null,
    needsPowerSyncRefresh: () => false,
  },
}));
jest.mock('../../EncryptionKeyManager', () => ({
  getOrCreateEncryptionKey: jest.fn(),
  deleteEncryptionKey: jest.fn(),
}));
jest.mock('../migrateToCipherDb', () => ({ migrateToCipherDb: jest.fn() }));
jest.mock('../dbFiles', () => ({
  DB_NAME: 'test.db',
  dbFileExists: jest.fn(),
  deleteDbFiles: jest.fn(),
}));
jest.mock('../../../utils/storage', () => ({ storageUtils: { getToken: () => null } }));

const apiUrl = (path: string) => `http://server.test/api${path}`;
const PATIENT = '11111111-1111-4111-8111-111111111111';
const VISIT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const T = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const P = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SERVER_DAY_VISIT = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const NOW = '2026-12-13T15:00:00.000Z';

function newService(): PowerSyncService {
  const service = new PowerSyncService();
  (service as any).loadGetApiUrl = async () => apiUrl;
  return service;
}

/** In-memory stand-in for the encounter and observation routes. */
class FakeServer {
  visits = new Map<string, { patientId: string; status: string }>();
  observations = new Map<string, { patientId: string; encounterId: string; status: string; valueNum?: number | null }>();
  requests: { method: string; path: string; body: any }[] = [];
  failures: { match: RegExp; status: number; times: number }[] = [];
  /** Refuse visit creates (to show the day's-visit fallback). */
  refuseVisits = false;

  fetch = async (url: string, init: { method: string; body?: string }) => {
    const path = url.replace('http://server.test/api', '');
    const body = init.body ? JSON.parse(init.body) : undefined;
    this.requests.push({ method: init.method, path, body });
    const failure = this.failures.find(f => f.match.test(path) && f.times > 0);
    if (failure) {
      failure.times--;
      return this.reply(failure.status, { error: 'forced' });
    }
    return this.route(init.method, path, body);
  };

  private reply(status: number, json: unknown) {
    return { ok: status >= 200 && status < 300, status, json: async () => json, text: async () => JSON.stringify(json) };
  }

  private route(method: string, path: string, body: any) {
    let m = /^\/patient\/([^/]+)\/encounters$/.exec(path);
    if (m && method === 'POST') {
      if (this.refuseVisits) return this.reply(400, { error: 'Invalid request' });
      const parsed = validateCreateEncounter(body);
      if (!parsed.ok) return this.reply(400, { error: 'Invalid request', details: parsed.errors });
      if (!this.visits.has(parsed.value.id!)) {
        this.visits.set(parsed.value.id!, { patientId: m[1], status: parsed.value.status ?? 'in_progress' });
      }
      return this.reply(201, { encounter: {} });
    }
    m = /^\/patient\/([^/]+)\/observations$/.exec(path);
    if (m && method === 'POST') {
      const parsed = validateCreateObservations(body);
      if (!parsed.ok) return this.reply(400, { error: 'Invalid request', details: parsed.errors });
      if (typeof body.utcOffsetMinutes !== 'number' || !body.localDate) return this.reply(400, { error: 'no day' });
      for (const item of parsed.value.items) {
        if (this.observations.has(item.id!)) continue; // retry-safe
        let encounterId = item.encounterId ?? null;
        if (encounterId && !this.visits.has(encounterId)) {
          return this.reply(409, { error: 'encounterId names no visit of this patient', code: 'encounter_not_found' });
        }
        if (!encounterId) {
          // The day's visit (Q73): one per day here
          if (!this.visits.has(SERVER_DAY_VISIT)) this.visits.set(SERVER_DAY_VISIT, { patientId: m[1], status: 'in_progress' });
          encounterId = SERVER_DAY_VISIT;
        }
        this.observations.set(item.id!, { patientId: m[1], encounterId, status: 'final', valueNum: item.valueNum });
      }
      return this.reply(201, { observations: [], encounters: [] });
    }
    m = /^\/patient\/([^/]+)\/observations\/([^/]+)$/.exec(path);
    if (m) {
      const row = this.observations.get(m[2]);
      if (!row) return this.reply(404, { error: 'Observation not found' });
      if (method === 'DELETE') {
        row.status = 'entered_in_error';
        return this.reply(200, { observation: {} });
      }
      if (method === 'PATCH') {
        const parsed = validateUpdateObservation(body);
        if (!parsed.ok) return this.reply(400, { error: 'Invalid request' });
        if (parsed.value.valueNum !== undefined) row.valueNum = parsed.value.valueNum;
        row.status = 'amended';
        return this.reply(200, { observation: {} });
      }
    }
    return this.reply(500, { error: `unrouted ${method} ${path}` });
  }
}

let clientId = 0;
function crud(table: string, op: 'PUT' | 'PATCH' | 'DELETE', id: string, opData?: Record<string, unknown>) {
  return { clientId: ++clientId, transactionId: clientId, table, op, id, opData };
}

const visitPut = () =>
  crud('patient_encounters', 'PUT', VISIT, {
    patient_id: PATIENT,
    class: 'AMB',
    status: 'in_progress',
    start_at: NOW,
    source: 'clinician',
    created_at: NOW,
    updated_at: NOW,
  });

const vitalPut = (id: string, code: string, value: number, unit: string) =>
  crud('patient_observations', 'PUT', id, {
    patient_id: PATIENT,
    encounter_id: VISIT,
    category: 'vital_signs',
    code_system: 'http://loinc.org',
    code,
    text: code === '8310-5' ? 'Temperature' : 'Pulse',
    value_num: value,
    unit,
    effective_at: NOW,
    status: 'final',
    source: 'clinician',
    created_at: NOW,
    updated_at: NOW,
  });

function fakeDb(batch: ReturnType<typeof crud>[]) {
  const complete = jest.fn(async () => {});
  return {
    complete,
    getCrudBatch: async () => (batch.length ? { crud: batch, complete, haveMore: false } : null),
    // Every local row asked for: a vital of PATIENT, whose chart names the patient.
    getAll: async () => [{ patient_id: PATIENT, category: 'vital_signs', first_name: 'Amal', last_name: 'Testrow' }],
  };
}

describe('PowerSyncService upload connector — visits and vitals', () => {
  let server: FakeServer;
  let realFetch: typeof fetch;

  beforeEach(() => {
    server = new FakeServer();
    realFetch = global.fetch;
    (global as any).fetch = server.fetch;
    uploadRefusalStore.dismissAll();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    (global as any).fetch = realFetch;
    jest.restoreAllMocks();
  });

  it('uploads the visit before its vitals, whatever the queue order', async () => {
    const service = newService();
    // A vital queued before its visit (e.g. two transactions in one batch)
    const db = fakeDb([vitalPut(T, '8310-5', 36.8, 'Cel'), visitPut(), vitalPut(P, '8867-4', 84, '/min')]);
    (service as any).db = db;
    await (service as any).uploadData(db);
    expect(server.requests.map(r => `${r.method} ${r.path.split('/').pop()}`)).toEqual([
      'POST encounters',
      'POST observations',
      'POST observations',
    ]);
    expect(server.observations.get(T)).toMatchObject({ encounterId: VISIT, valueNum: 36.8 });
    expect(db.complete).toHaveBeenCalledTimes(1);
  });

  it('keeps the batch on a 5xx and makes no duplicates when it goes again', async () => {
    const service = newService();
    const batch = [visitPut(), vitalPut(T, '8310-5', 36.8, 'Cel'), vitalPut(P, '8867-4', 84, '/min')];
    server.failures.push({ match: /observations$/, status: 503, times: 1 });
    const db = fakeDb(batch);
    (service as any).db = db;
    await expect((service as any).uploadData(db)).rejects.toThrow();
    expect(db.complete).not.toHaveBeenCalled();
    await (service as any).uploadData(db);
    expect(db.complete).toHaveBeenCalledTimes(1);
    expect(server.visits.size).toBe(1);
    expect(server.observations.size).toBe(2);
    expect(server.requests.filter(r => r.path.endsWith('/encounters'))).toHaveLength(2); // same id twice
  });

  it('files vitals in the day\'s visit when the server refused the phone\'s visit', async () => {
    const service = newService();
    server.refuseVisits = true;
    const db = fakeDb([visitPut(), vitalPut(T, '8310-5', 36.8, 'Cel')]);
    (service as any).db = db;
    await (service as any).uploadData(db);
    expect(server.visits.has(VISIT)).toBe(false);
    expect(server.observations.get(T)).toMatchObject({ encounterId: SERVER_DAY_VISIT });
    expect(db.complete).toHaveBeenCalledTimes(1);
    // The visit itself was refused: the sync sheet says so (sync rig F1). The vital was kept.
    expect(uploadRefusalStore.list()).toEqual([
      expect.objectContaining({
        table: 'patient_encounters',
        op: 'PUT',
        recordId: VISIT,
        status: 400,
        message: 'Invalid request',
        entry: 'A visit',
        patientName: 'Amal Testrow',
      }),
    ]);
  });

  it('lists a refused vital and a refused removal of one in the sync sheet', async () => {
    const service = newService();
    server.visits.set(VISIT, { patientId: PATIENT, status: 'in_progress' });
    server.failures.push({ match: /observations$/, status: 403, times: 1 });
    // P is not on the server: its removal is answered 404.
    const db = fakeDb([
      vitalPut(T, '8310-5', 36.8, 'Cel'),
      crud('patient_observations', 'PATCH', P, { status: 'entered_in_error', updated_at: NOW }),
    ]);
    (service as any).db = db;
    await (service as any).uploadData(db);
    expect(db.complete).toHaveBeenCalledTimes(1);
    expect(uploadRefusalStore.list()).toEqual([
      expect.objectContaining({ table: 'patient_observations', recordId: T, status: 403, message: 'forced', entry: 'A vital sign' }),
      expect.objectContaining({
        table: 'patient_observations',
        recordId: P,
        status: 404,
        message: 'Observation not found',
        entry: 'The removal of a vital sign',
        patientName: 'Amal Testrow',
      }),
    ]);
  });

  it('sends an edit as PATCH and a remove as DELETE', async () => {
    const service = newService();
    server.visits.set(VISIT, { patientId: PATIENT, status: 'in_progress' });
    server.observations.set(T, { patientId: PATIENT, encounterId: VISIT, status: 'final', valueNum: 36.8 });
    server.observations.set(P, { patientId: PATIENT, encounterId: VISIT, status: 'final', valueNum: 84 });
    const db = fakeDb([
      crud('patient_observations', 'PATCH', T, { value_num: 37.2, updated_at: NOW }),
      crud('patient_observations', 'PATCH', P, { status: 'entered_in_error', updated_at: NOW }),
    ]);
    (service as any).db = db;
    await (service as any).uploadData(db);
    expect(server.observations.get(T)).toMatchObject({ valueNum: 37.2, status: 'amended' });
    expect(server.observations.get(P)?.status).toBe('entered_in_error');
    expect(server.requests.map(r => r.method)).toEqual(['PATCH', 'DELETE']);
  });
});
