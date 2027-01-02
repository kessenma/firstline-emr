// The upload connector end to end, without a device: PowerSyncService.uploadData runs real
// CRUD batches against an in-memory stand-in for the list-item and patient routes, which
// checks bodies with the same shared validators the server uses. Native modules are mocked.
import {
  validateCreateListItems,
  validateUpdateListItem,
  type ListItemKind,
} from '@firstline/shared/clinical';
import { PowerSyncService } from '../PowerSyncService';
import { MAX_NOT_FOUND_RETRIES } from '../listItemUpload';
import { SERVER_ERROR_GIVE_UP_MS } from '../uploadOutcome';
import { refusalSummary, uploadRefusalStore } from '../uploadRefusals';
import { sessionEvents } from '../../sessionEvents';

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

/** A service whose getApiUrl points at the fake server (the real one loads config lazily). */
function newService(): PowerSyncService {
  const service = new PowerSyncService();
  (service as any).loadGetApiUrl = async () => apiUrl;
  return service;
}

const EXISTING = '11111111-1111-4111-8111-111111111111';
const NEW_PATIENT = '33333333-3333-4333-8333-333333333333';
const ITEM = '22222222-2222-4222-8222-222222222222';
const ITEM_2 = '44444444-4444-4444-8444-444444444444';
const SECRET_TEXT = 'Made-up medicine 5 mg';

type ServerItem = { patientId: string; kind: ListItemKind; fields: Record<string, unknown> };

/** In-memory stand-in for POST /api/patient and the list-item routes. */
class FakeServer {
  patients = new Set<string>([EXISTING]);
  items = new Map<string, ServerItem>();
  notes = new Map<string, Record<string, any>>();
  requests: { method: string; path: string; body: any }[] = [];
  /** Answer the next request whose path matches with this status (or throw for 'network'). */
  failures: { match: RegExp; status: number | 'network'; times: number }[] = [];

  fetch = async (url: string, init: { method: string; body?: string }) => {
    const path = url.replace('http://server.test/api', '');
    const body = init.body ? JSON.parse(init.body) : undefined;
    this.requests.push({ method: init.method, path, body });
    const failure = this.failures.find(f => f.match.test(path) && f.times > 0);
    if (failure) {
      failure.times--;
      if (failure.status === 'network') throw new TypeError('Network request failed');
      return this.reply(failure.status, { error: 'forced' });
    }
    return this.route(init.method, path, body);
  };

  private reply(status: number, json: unknown) {
    return {
      ok: status >= 200 && status < 300,
      status,
      statusText: String(status),
      json: async () => json,
      text: async () => JSON.stringify(json),
    };
  }

  private route(method: string, path: string, body: any) {
    if (method === 'POST' && path === '/patient') {
      if (this.patients.has(body.id)) return this.reply(409, { error: 'exists' });
      this.patients.add(body.id);
      return this.reply(201, { id: body.id });
    }
    if (method === 'PATCH' && /^\/patient\/[^/]+$/.test(path)) {
      return this.reply(this.patients.has(path.split('/')[2]) ? 200 : 404, {});
    }
    // The doctor-notes route with DB-12's rule: an edit of a note it doesn't have is a 409.
    const notePath = /^\/patient\/([^/]+)\/notes\/doctor-notes$/.exec(path);
    if (notePath && method === 'PATCH') {
      const existing = this.notes.get(body.noteId);
      if (existing) {
        Object.assign(existing, body);
        return this.reply(200, {});
      }
      if (!body.noteType || !body.email) return this.reply(409, { error: 'Note not found' });
      this.notes.set(body.noteId, { ...body });
      return this.reply(201, {});
    }
    let m = /^\/patient\/([^/]+)\/list-items$/.exec(path);
    if (m && method === 'POST') {
      const patientId = m[1];
      if (!this.patients.has(patientId)) return this.reply(404, { error: 'Patient Not Found' });
      const parsed = validateCreateListItems(body);
      if (!parsed.ok) return this.reply(400, { error: 'Invalid request', details: parsed.errors });
      for (const input of parsed.value.items) {
        const existing = this.items.get(input.id!);
        if (existing && existing.patientId !== patientId) return this.reply(409, { error: 'id' });
        if (existing) continue; // retry-safe: the row already there is returned unchanged
        const { id: _id, kind, ...fields } = input;
        this.items.set(input.id!, { patientId, kind, fields: { status: 'active', ...fields } });
      }
      return this.reply(201, { items: [] });
    }
    m = /^\/patient\/([^/]+)\/list-items\/([^/]+)$/.exec(path);
    if (m && method === 'PATCH') {
      const [, patientId, itemId] = m;
      if (!this.patients.has(patientId)) return this.reply(404, { error: 'Patient Not Found' });
      const item = this.items.get(itemId);
      if (!item || item.patientId !== patientId) return this.reply(404, { error: 'Item not found' });
      const parsed = validateUpdateListItem(body, item.kind);
      if (!parsed.ok) return this.reply(400, { error: 'Invalid request', details: parsed.errors });
      Object.assign(item.fields, parsed.value);
      return this.reply(200, { item: {} });
    }
    return this.reply(500, { error: `unrouted ${method} ${path}` });
  }

  listItemRequests() {
    return this.requests.filter(r => r.path.includes('/list-items'));
  }
}

let clientId = 0;
function crud(table: string, op: 'PUT' | 'PATCH' | 'DELETE', id: string, opData?: Record<string, unknown>) {
  return { clientId: ++clientId, transactionId: clientId, table, op, id, opData };
}

function insertItem(id: string, patientId: string, extra: Record<string, unknown> = {}) {
  return crud('patient_list_items', 'PUT', id, {
    patient_id: patientId,
    kind: 'medication',
    text: SECRET_TEXT,
    status: 'active',
    dose_text: '1 tablet daily',
    source: 'clinician',
    created_at: '2026-12-13T10:00:00.000Z',
    updated_at: '2026-12-13T10:00:00.000Z',
    ...extra,
  });
}

function insertPatient(id: string) {
  return crud('patients', 'PUT', id, { first_name: 'Test', last_name: 'Patient', created_at: 'x' });
}

/** A PowerSync database with one CRUD batch and a local patient_list_items table. */
function fakeDb(batch: ReturnType<typeof crud>[], localRows: Record<string, { patient_id: string }>) {
  const complete = jest.fn(async () => {});
  return {
    complete,
    getCrudBatch: async () => (batch.length ? { crud: batch, complete, haveMore: false } : null),
    getAll: async (_sql: string, params: string[]) => (localRows[params[0]] ? [localRows[params[0]]] : []),
  };
}

describe('PowerSyncService upload connector — patient_list_items', () => {
  let server: FakeServer;
  let service: PowerSyncService;
  let output: string[];
  const realFetch = global.fetch;

  beforeEach(() => {
    server = new FakeServer();
    (global as any).fetch = jest.fn(server.fetch);
    service = newService();
    output = [];
    for (const level of ['log', 'warn', 'error', 'info'] as const) {
      jest.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        output.push(args.map(a => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
      });
    }
  });

  afterEach(() => {
    (global as any).fetch = realFetch;
    jest.restoreAllMocks();
  });

  async function upload(batch: ReturnType<typeof crud>[], localRows: Record<string, { patient_id: string }> = {}) {
    const db = fakeDb(batch, localRows);
    (service as any).db = db;
    const result = await (service as any)
      .uploadData(db)
      .then(() => 'ok' as const, (e: Error) => e);
    return { db, result };
  }

  it('creating twice with the same id leaves one row (retry-safe POST)', async () => {
    const change = insertItem(ITEM, EXISTING);
    const first = await upload([change]);
    const second = await upload([change]);
    expect(first.result).toBe('ok');
    expect(second.result).toBe('ok');
    expect(first.db.complete).toHaveBeenCalled();
    expect(second.db.complete).toHaveBeenCalled();
    expect(server.items.size).toBe(1);
    expect(server.listItemRequests().map(r => `${r.method} ${r.path}`)).toEqual([
      `POST /patient/${EXISTING}/list-items`,
      `POST /patient/${EXISTING}/list-items`,
    ]);
  });

  it('an edit right after the create, in one batch, lands on the new row', async () => {
    const { result, db } = await upload(
      [
        insertItem(ITEM, EXISTING),
        crud('patient_list_items', 'PATCH', ITEM, { dose_text: '2 tablets daily', updated_at: 'y' }),
      ],
      { [ITEM]: { patient_id: EXISTING } },
    );
    expect(result).toBe('ok');
    expect(db.complete).toHaveBeenCalled();
    expect(server.items.get(ITEM)!.fields.doseText).toBe('2 tablets daily');
    expect(server.listItemRequests().map(r => r.method)).toEqual(['POST', 'PATCH']);
  });

  it('a stale offline edit after a web edit sends only its own changed field', async () => {
    server.items.set(ITEM, {
      patientId: EXISTING,
      kind: 'medication',
      fields: { text: SECRET_TEXT, doseText: '1 tablet daily', note: 'set on web later', status: 'active' },
    });
    const { result } = await upload(
      [crud('patient_list_items', 'PATCH', ITEM, { dose_text: '3 tablets daily', updated_at: 'z' })],
      { [ITEM]: { patient_id: EXISTING } },
    );
    expect(result).toBe('ok');
    expect(server.listItemRequests()[0].body).toEqual({ doseText: '3 tablets daily' });
    expect(server.items.get(ITEM)!.fields).toMatchObject({
      note: 'set on web later',
      doseText: '3 tablets daily',
    });
  });

  it('remove uploads status entered_in_error; a local DELETE is skipped', async () => {
    server.items.set(ITEM, { patientId: EXISTING, kind: 'medication', fields: { status: 'active' } });
    const { result } = await upload(
      [
        crud('patient_list_items', 'PATCH', ITEM, { status: 'entered_in_error', updated_at: 'z' }),
        crud('patient_list_items', 'DELETE', ITEM_2),
      ],
      { [ITEM]: { patient_id: EXISTING } },
    );
    expect(result).toBe('ok');
    expect(server.items.get(ITEM)!.fields.status).toBe('entered_in_error');
    expect(server.listItemRequests()).toHaveLength(1);
  });

  it('an item for a patient created in the same batch uploads after the patient', async () => {
    const { result, db } = await upload([
      insertItem(ITEM_2, EXISTING), // an item for an existing patient comes first
      insertPatient(NEW_PATIENT),
      insertItem(ITEM, NEW_PATIENT),
    ]);
    expect(result).toBe('ok');
    expect(db.complete).toHaveBeenCalled();
    expect(server.requests.map(r => `${r.method} ${r.path}`)).toEqual([
      'POST /patient',
      `POST /patient/${EXISTING}/list-items`,
      `POST /patient/${NEW_PATIENT}/list-items`,
    ]);
    expect(server.items.get(ITEM)!.patientId).toBe(NEW_PATIENT);
  });

  it('keeps the batch when the patient upload fails, so its items go again later (404)', async () => {
    server.failures.push({ match: /^\/patient$/, status: 503, times: 1 });
    const batch = [insertPatient(NEW_PATIENT), insertItem(ITEM, NEW_PATIENT)];

    const first = await upload(batch);
    expect(first.result).toBeInstanceOf(Error);
    expect(first.db.complete).not.toHaveBeenCalled();
    expect(server.items.size).toBe(0);

    const second = await upload(batch);
    expect(second.result).toBe('ok');
    expect(second.db.complete).toHaveBeenCalled();
    expect(server.items.get(ITEM)!.patientId).toBe(NEW_PATIENT);
  });

  it('stops retrying after the budget when the patient upload keeps failing', async () => {
    server.failures.push({ match: /^\/patient$/, status: 400, times: 100 });
    const batch = [insertPatient(NEW_PATIENT), insertItem(ITEM, NEW_PATIENT)];
    for (let i = 0; i < MAX_NOT_FOUND_RETRIES; i++) {
      const attempt = await upload(batch);
      expect(attempt.db.complete).not.toHaveBeenCalled();
    }
    const last = await upload(batch);
    expect(last.result).toBe('ok');
    expect(last.db.complete).toHaveBeenCalled();
  });

  it('drops a 404 for a patient that is not uploading (it can never clear)', async () => {
    const { result, db } = await upload([insertItem(ITEM, NEW_PATIENT)]);
    expect(result).toBe('ok');
    expect(db.complete).toHaveBeenCalled();
    expect(server.listItemRequests()).toHaveLength(1);
  });

  it.each([400, 409])('drops a refused change (%i), completes the batch, logs no item text', async status => {
    server.failures.push({ match: /list-items/, status, times: 1 });
    const { result, db } = await upload([insertItem(ITEM, EXISTING, { note: 'private note' })]);
    expect(result).toBe('ok');
    expect(db.complete).toHaveBeenCalled();
    const log = output.join('\n');
    expect(log).toContain(`refused by the server (${status})`);
    expect(log).not.toContain(SECRET_TEXT);
    expect(log).not.toContain('private note');
    expect(log).not.toContain('1 tablet daily');
  });

  it.each([
    ['5xx', 500],
    ['401', 401],
    ['network error', 'network' as const],
  ])('keeps the batch on %s', async (_label, status) => {
    server.failures.push({ match: /list-items/, status, times: 1 });
    const { result, db } = await upload([insertItem(ITEM, EXISTING)]);
    expect(result).toBeInstanceOf(Error);
    expect(db.complete).not.toHaveBeenCalled();
    expect(output.join('\n')).not.toContain(SECRET_TEXT);
  });

  it('an upload refused as not signed in asks for a check of the session; other retries do not', async () => {
    // Without this the SDK sends the same change of an ended session (signed out elsewhere,
    // an app too old for the server) again until some other request notices it ended.
    const asked = jest.fn();
    const stop = sessionEvents.onUnauthorized(asked);
    server.failures.push({ match: /list-items/, status: 401, times: 1 });
    await upload([insertItem(ITEM, EXISTING)]);
    expect(asked).toHaveBeenCalledTimes(1);

    for (const status of [500, 429, 'network' as const]) {
      server.failures.push({ match: /list-items/, status, times: 1 });
      await upload([insertItem(ITEM_2, EXISTING)]);
    }
    expect(asked).toHaveBeenCalledTimes(1);
    stop();
  });

  it('a list-item retry keeps the whole batch, other tables included', async () => {
    server.failures.push({ match: /list-items/, status: 502, times: 1 });
    const { result, db } = await upload([
      crud('rx_orders', 'PUT', 'rx1', { patient_id: EXISTING }),
      insertItem(ITEM, EXISTING),
    ]);
    expect(result).toBeInstanceOf(Error);
    expect(db.complete).not.toHaveBeenCalled();
  });
});

describe('PowerSyncService upload connector — registry', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    (global as any).fetch = realFetch;
    jest.restoreAllMocks();
  });

  it('skips server-written tables without a request and completes the batch', async () => {
    const fetchMock = jest.fn();
    (global as any).fetch = fetchMock;
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const service = newService();
    const db = fakeDb(
      [
        crud('rx_orders', 'PUT', 'rx1', { patient_id: EXISTING }),
        crud('care_team_conflicts', 'PATCH', 'c1', { status: 'x' }),
      ],
      {},
    );
    await (service as any).uploadData(db);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.complete).toHaveBeenCalled();
  });

  it('still maps patients through the standard route (POST, 409 → PATCH)', async () => {
    const server = new FakeServer();
    (global as any).fetch = jest.fn(server.fetch);
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const service = newService();
    const db = fakeDb([insertPatient(EXISTING)], {});
    await (service as any).uploadData(db);
    expect(server.requests.map(r => `${r.method} ${r.path}`)).toEqual([
      'POST /patient',
      `PATCH /patient/${EXISTING}`,
    ]);
  });
});

describe('PowerSyncService upload connector — refusals and retries (DB-6)', () => {
  const realFetch = global.fetch;
  let server: FakeServer;
  let service: PowerSyncService;
  const NOTE = '55555555-5555-4555-8555-555555555555';
  const AUTHOR = '66666666-6666-4666-8666-666666666666';
  const patientEdit = () => crud('patients', 'PATCH', EXISTING, { city: 'Irbid' });
  const noteEdit = () => crud('notes', 'PATCH', NOTE, { content: '{"subjective":"edited"}' });
  const localNote = {
    patient_id: EXISTING,
    email: 'doc@example.test',
    note_type: 'subjective',
    author_id: AUTHOR,
    author_name: 'Made Up',
    content: '{"subjective":"edited"}',
    draft: 0,
  };

  beforeEach(() => {
    server = new FakeServer();
    (global as any).fetch = jest.fn(server.fetch);
    service = newService();
    uploadRefusalStore.dismissAll();
    for (const level of ['log', 'warn', 'error', 'info'] as const) {
      jest.spyOn(console, level).mockImplementation(() => {});
    }
  });

  afterEach(() => {
    (global as any).fetch = realFetch;
    jest.restoreAllMocks();
  });

  async function upload(batch: ReturnType<typeof crud>[], localRows: Record<string, any> = {}) {
    const db = fakeDb(batch, localRows);
    (service as any).db = db;
    const result = await (service as any).uploadData(db).then(
      () => 'ok' as const,
      (e: Error) => e,
    );
    return { db, result };
  }

  it('a 5xx on a note keeps the batch even when the patient edit in it went through', async () => {
    server.notes.set(NOTE, { noteId: NOTE });
    server.failures.push({ match: /doctor-notes/, status: 503, times: 1 });
    const { db, result } = await upload([patientEdit(), noteEdit()], { [NOTE]: localNote });
    expect(result).toBeInstanceOf(Error);
    expect(db.complete).not.toHaveBeenCalled();
    expect(uploadRefusalStore.list()).toHaveLength(0);
  });

  it('no network on a patient edit keeps the batch', async () => {
    server.failures.push({ match: /^\/patient\/[^/]+$/, status: 'network', times: 1 });
    const { db, result } = await upload([patientEdit()]);
    expect(result).toBeInstanceOf(Error);
    expect(db.complete).not.toHaveBeenCalled();
  });

  it('a refused patient edit is dropped and listed with the server sentence', async () => {
    server.failures.push({ match: /^\/patient\/[^/]+$/, status: 400, times: 1 });
    const { db, result } = await upload([patientEdit()]);
    expect(result).toBe('ok');
    expect(db.complete).toHaveBeenCalled();
    expect(uploadRefusalStore.list()).toEqual([
      expect.objectContaining({ table: 'patients', op: 'PATCH', recordId: EXISTING, status: 400, message: 'forced' }),
    ]);
  });

  // Sync rig F1: list entries went through their own rules file, whose refusal the connector
  // dropped without listing it.
  it('a refused list entry is listed, with its kind and the chart it was for', async () => {
    // The chart is no longer this person's to open (it moved to another specialty): 404.
    const AWAY = NEW_PATIENT;
    const { db, result } = await upload([insertItem(ITEM, AWAY, { kind: 'allergy' })], {
      [AWAY]: { first_name: 'Amal', last_name: 'Testrow' },
    });
    expect(result).toBe('ok');
    expect(db.complete).toHaveBeenCalled();
    expect(uploadRefusalStore.list()).toEqual([
      expect.objectContaining({
        table: 'patient_list_items',
        op: 'PUT',
        recordId: ITEM,
        status: 404,
        message: 'Patient Not Found',
        entry: 'An allergy',
        patientName: 'Amal Testrow',
      }),
    ]);
    expect(refusalSummary(uploadRefusalStore.list())).toBe(
      "An allergy for Amal Testrow wasn't saved on the server: Patient Not Found",
    );
  });

  it('a refused edit of a list entry is listed too; the kind comes from the local row', async () => {
    const { result } = await upload(
      [crud('patient_list_items', 'PATCH', ITEM, { dose_text: '2 tablets daily', updated_at: 'y' })],
      { [ITEM]: { patient_id: EXISTING, kind: 'medication' }, [EXISTING]: { first_name: 'Test', last_name: 'Patient' } },
    );
    expect(result).toBe('ok');
    expect(uploadRefusalStore.list()).toEqual([
      expect.objectContaining({
        table: 'patient_list_items',
        op: 'PATCH',
        recordId: ITEM,
        status: 404,
        message: 'Item not found',
        entry: 'A change to a medicine',
        patientName: 'Test Patient',
      }),
    ]);
  });

  it('a refusal is still listed when the local rows cannot be read', async () => {
    const db = fakeDb([insertItem(ITEM, NEW_PATIENT)], {});
    db.getAll = async () => {
      throw new Error('database closed');
    };
    (service as any).db = db;
    await (service as any).uploadData(db);
    expect(db.complete).toHaveBeenCalled();
    // The kind is in the queued insert itself; the chart's name is not.
    expect(uploadRefusalStore.list()).toEqual([
      expect.objectContaining({ table: 'patient_list_items', recordId: ITEM, status: 404, entry: 'A medicine' }),
    ]);
    expect(uploadRefusalStore.list()[0].patientName).toBeUndefined();
  });

  it('a note that keeps getting 5xx counts as refused after the give-up time', async () => {
    server.notes.set(NOTE, { noteId: NOTE });
    server.failures.push({ match: /doctor-notes/, status: 500, times: 2 });
    const change = noteEdit();
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const first = await upload([change], { [NOTE]: localNote });
    expect(first.db.complete).not.toHaveBeenCalled();
    now.mockReturnValue(1_000_000 + SERVER_ERROR_GIVE_UP_MS);
    const second = await upload([change], { [NOTE]: localNote });
    expect(second.result).toBe('ok');
    expect(second.db.complete).toHaveBeenCalled();
    expect(uploadRefusalStore.list()[0]).toMatchObject({ table: 'notes', status: 500 });
  });

  it('a new note reaches the server with its author (DB-1)', async () => {
    const { result } = await upload([crud('notes', 'PUT', NOTE, localNote)]);
    expect(result).toBe('ok');
    expect(server.notes.get(NOTE)).toMatchObject({ authorID: AUTHOR, authorId: AUTHOR });
  });

  it('an edit of a note the server lost is sent again as the whole note (DB-12)', async () => {
    const { result, db } = await upload([noteEdit()], { [NOTE]: localNote });
    expect(result).toBe('ok');
    expect(db.complete).toHaveBeenCalled();
    const notes = server.requests.filter(r => r.path.endsWith('/doctor-notes'));
    expect(notes).toHaveLength(2);
    expect(notes[0].body).toEqual({ content: { subjective: 'edited' }, noteId: NOTE });
    expect(server.notes.get(NOTE)).toMatchObject({ noteType: 'subjective', email: 'doc@example.test', authorID: AUTHOR });
  });
});

// Sync rig F6. A batch used to be marked done as soon as one of its tables went through, even
// when another table had thrown: the changes of that table left the queue unsent, with no word.
describe('PowerSyncService upload connector — a batch is done only when every change is settled', () => {
  const realFetch = global.fetch;
  const { TokenStorage } = jest.requireMock('../../TokenStorage') as { TokenStorage: { getAuthToken: () => string | null } };
  let server: FakeServer;
  let service: PowerSyncService;
  const NOTE = '55555555-5555-4555-8555-555555555555';
  const OTHER = '77777777-7777-4777-8777-777777777777';
  const cityEdit = (id: string) => crud('patients', 'PATCH', id, { city: 'Irbid' });
  const noteEdit = () => crud('notes', 'PATCH', NOTE, { content: '{"subjective":"edited"}' });
  const localNote = { patient_id: EXISTING, email: 'doc@example.test', note_type: 'subjective' };

  beforeEach(() => {
    server = new FakeServer();
    server.patients.add(OTHER);
    server.notes.set(NOTE, { noteId: NOTE });
    (global as any).fetch = jest.fn(server.fetch);
    service = newService();
    uploadRefusalStore.dismissAll();
    for (const level of ['log', 'warn', 'error', 'info'] as const) {
      jest.spyOn(console, level).mockImplementation(() => {});
    }
  });

  afterEach(() => {
    (global as any).fetch = realFetch;
    jest.restoreAllMocks();
  });

  async function upload(batch: ReturnType<typeof crud>[], localRows: Record<string, any> = {}) {
    const db = fakeDb(batch, localRows);
    (service as any).db = db;
    const result = await (service as any).uploadData(db).then(
      () => 'ok' as const,
      (e: Error) => e,
    );
    return { db, result };
  }

  /** The next upload of a patient edit fails inside the app, `times` times. */
  function breakPatientEdits(id: string, times: number) {
    const real = (service as any).processChange.bind(service);
    let left = times;
    jest.spyOn(service as any, 'processChange').mockImplementation(async (...args: any[]) => {
      if (args[1].id === id && left > 0) {
        left--;
        throw new TypeError('made-up error inside the app');
      }
      return real(...args);
    });
  }

  it('signing out while a batch uploads keeps it: the token goes after the first table', async () => {
    // AuthContext.logout clears the tokens before it closes the database.
    let signedIn = true;
    jest.spyOn(TokenStorage, 'getAuthToken').mockImplementation(() => (signedIn ? 'test-auth-token' : null));
    const sent = server.fetch;
    (global as any).fetch = jest.fn(async (url: string, init: any) => {
      const answer = await sent(url, init);
      signedIn = false;
      return answer;
    });
    const batch = [insertPatient(NEW_PATIENT), insertItem(ITEM, NEW_PATIENT)];

    const first = await upload(batch);
    expect(first.result).toBeInstanceOf(Error);
    expect(first.db.complete).not.toHaveBeenCalled();
    expect(server.patients.has(NEW_PATIENT)).toBe(true);
    expect(server.items.size).toBe(0);

    // Signed in again: the whole batch goes, and the patient is not made twice.
    signedIn = true;
    (global as any).fetch = jest.fn(server.fetch);
    const second = await upload(batch);
    expect(second.result).toBe('ok');
    expect(second.db.complete).toHaveBeenCalled();
    expect(server.items.get(ITEM)!.patientId).toBe(NEW_PATIENT);
    expect(uploadRefusalStore.list()).toHaveLength(0);
  });

  it('an error inside the app in one table keeps the batch, although another table went through', async () => {
    jest.spyOn(service as any, 'processNoteChange').mockRejectedValueOnce(new TypeError('made-up error inside the app'));
    const batch = [cityEdit(EXISTING), noteEdit()];

    const first = await upload(batch, { [NOTE]: localNote });
    expect(first.result).toBeInstanceOf(Error);
    expect(first.db.complete).not.toHaveBeenCalled();
    expect(server.requests.filter(r => r.path.endsWith('/doctor-notes'))).toHaveLength(0);

    const second = await upload(batch, { [NOTE]: localNote });
    expect(second.result).toBe('ok');
    expect(second.db.complete).toHaveBeenCalled();
    expect(server.requests.filter(r => r.path.endsWith('/doctor-notes'))).toHaveLength(1);
    expect(uploadRefusalStore.list()).toHaveLength(0);
  });

  it('one change failing inside the app, among others of its table, keeps the batch too', async () => {
    breakPatientEdits(OTHER, 1);
    const batch = [cityEdit(EXISTING), cityEdit(OTHER)];

    const first = await upload(batch);
    expect(first.result).toBeInstanceOf(Error);
    expect(first.db.complete).not.toHaveBeenCalled();

    const second = await upload(batch);
    expect(second.result).toBe('ok');
    expect(second.db.complete).toHaveBeenCalled();
    expect(server.requests.map(r => r.path)).toContain(`/patient/${OTHER}`);
  });

  it('a change that keeps failing inside the app is given up after a while and listed; the rest go', async () => {
    breakPatientEdits(OTHER, 100);
    const batch = [cityEdit(OTHER), cityEdit(EXISTING), noteEdit()];
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);

    const first = await upload(batch, { [NOTE]: localNote });
    expect(first.result).toBeInstanceOf(Error);
    expect(first.db.complete).not.toHaveBeenCalled();
    expect(uploadRefusalStore.list()).toHaveLength(0);

    now.mockReturnValue(1_000_000 + SERVER_ERROR_GIVE_UP_MS);
    const later = await upload(batch, { [NOTE]: localNote });
    expect(later.result).toBe('ok');
    expect(later.db.complete).toHaveBeenCalled();
    expect(uploadRefusalStore.list()).toEqual([
      expect.objectContaining({
        table: 'patients',
        op: 'PATCH',
        recordId: OTHER,
        status: 0,
        message: 'The app could not send it. Please enter it again.',
      }),
    ]);
    expect(server.requests.map(r => r.path)).toEqual(
      expect.arrayContaining([`/patient/${EXISTING}`, `/patient/${EXISTING}/notes/doctor-notes`]),
    );
  });

  it('with no session at all nothing is sent and the batch stays', async () => {
    jest.spyOn(TokenStorage, 'getAuthToken').mockReturnValue(null);
    const { db, result } = await upload([cityEdit(EXISTING)]);
    expect(result).toBeInstanceOf(Error);
    expect((result as Error).name).toBe('UploadRetryError');
    expect(db.complete).not.toHaveBeenCalled();
    expect(server.requests).toHaveLength(0);
  });
});
