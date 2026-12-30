// Data Exchange requests on the phone (admin parity M6f): the upload with progress (what it
// sends, how it ends: answer, refusal, no connection, stopped, demo) and the connection read.
import { installRecordingFormData, type RecordingFormData } from '../../../testing/recordingFormData';

jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'tok' } }));
jest.mock('../../../config', () => ({
  getApiUrl: (p = '') => `https://clinic.example.test/api${p}`,
  getBaseUrl: () => 'https://clinic.example.test',
}));
jest.mock('../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));
jest.mock('../../../services/demoUploads', () => {
  const state = { demo: false };
  return {
    __state: state,
    assertUploadAllowed: () => {
      if (state.demo) {
        const { DemoBlockedError } = jest.requireActual('../../../utils/demoBlocked');
        throw new DemoBlockedError();
      }
    },
  };
});

import { getConnection, startPull, uploadImportFile, UPLOAD_CANCELLED, type UploadXhr } from '../dataExchangeApi';

class FakeXhr implements UploadXhr {
  status = 0;
  responseText = '';
  upload: UploadXhr['upload'] = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  opened: [string, string] | null = null;
  headers: Record<string, string> = {};
  body: unknown = null;
  open(method: string, url: string) {
    this.opened = [method, url];
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
  abort() {
    this.onabort?.();
  }
}

const file = { uri: 'file:///tmp/charts.ndjson.gz', name: 'charts.ndjson.gz', size: 4096 };
const jobJson = JSON.stringify({ job: { id: 'j1', kind: 'import_file', status: 'queued', needsStep: true } });

let restore: () => void;
beforeAll(() => {
  restore = installRecordingFormData();
});
afterAll(() => restore());
afterEach(() => {
  jest.requireMock('../../../services/demoUploads').__state.demo = false;
});

describe('uploadImportFile', () => {
  it('posts the file, its kind and the mission with the token, and reports progress', async () => {
    const xhr = new FakeXhr();
    const progress: Array<[number, number]> = [];
    const handle = uploadImportFile(file, 'm1', (a, b) => progress.push([a, b]), () => xhr);
    expect(xhr.opened).toEqual(['POST', 'https://clinic.example.test/api/admin/data-exchange/jobs']);
    expect(xhr.headers.Authorization).toBe('Bearer tok');
    expect((xhr.body as RecordingFormData).parts).toEqual([
      ['kind', 'import_file'],
      ['file', { uri: file.uri, name: file.name, type: 'application/gzip' }],
      ['missionId', 'm1'],
    ]);
    xhr.upload.onprogress?.({ loaded: 1024, total: 4096, lengthComputable: true });
    xhr.upload.onprogress?.({ loaded: 4096, total: 4096, lengthComputable: true });
    xhr.status = 201;
    xhr.responseText = jobJson;
    xhr.onload?.();
    await expect(handle.done).resolves.toMatchObject({ ok: true, data: { id: 'j1' } });
    expect(progress).toEqual([
      [1024, 4096],
      [4096, 4096],
    ]);
  });

  it('leaves the mission out when none is chosen', () => {
    const xhr = new FakeXhr();
    uploadImportFile(file, null, () => {}, () => xhr);
    expect((xhr.body as RecordingFormData).parts.map(p => p[0])).toEqual(['kind', 'file']);
  });

  it("shows the route's own refusal (too large) and no connection", async () => {
    const xhr = new FakeXhr();
    const handle = uploadImportFile(file, null, () => {}, () => xhr);
    xhr.status = 413;
    xhr.responseText = JSON.stringify({ error: 'The file is too large' });
    xhr.onload?.();
    await expect(handle.done).resolves.toEqual({ ok: false, status: 413, message: 'The file is too large' });

    const xhr2 = new FakeXhr();
    const handle2 = uploadImportFile(file, null, () => {}, () => xhr2);
    xhr2.onerror?.();
    await expect(handle2.done).resolves.toMatchObject({ ok: false, status: 0 });
  });

  it('stopping the upload ends it as cancelled', async () => {
    const xhr = new FakeXhr();
    const handle = uploadImportFile(file, null, () => {}, () => xhr);
    handle.cancel();
    await expect(handle.done).resolves.toEqual({ ok: false, status: -1, message: UPLOAD_CANCELLED });
  });

  it('sends nothing on a demo', () => {
    jest.requireMock('../../../services/demoUploads').__state.demo = true;
    const make = jest.fn(() => new FakeXhr());
    expect(() => uploadImportFile(file, null, () => {}, make)).toThrow();
    expect(make).not.toHaveBeenCalled();
  });
});

describe('connection and pull', () => {
  const realFetch = global.fetch;
  const res = (status: number, body: unknown) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  });
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('a 503 reads as not set up; an answer passes through', async () => {
    global.fetch = jest.fn(async () => res(503, { error: 'x', setting: 'FHIR_CONNECTION_KEY' })) as unknown as typeof fetch;
    await expect(getConnection()).resolves.toEqual({ ok: true, data: { connection: null, configured: false } });
    global.fetch = jest.fn(async () => res(200, { connection: null, configured: true })) as unknown as typeof fetch;
    await expect(getConnection()).resolves.toEqual({ ok: true, data: { connection: null, configured: true } });
  });

  it('a pull names the mission for new patients', async () => {
    const fetchMock = jest.fn(async () => res(201, JSON.parse(jobJson)));
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(startPull('m2')).resolves.toMatchObject({ ok: true, data: { id: 'j1' } });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://clinic.example.test/api/admin/data-exchange/connection/pull');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ missionId: 'm2' });
  });
});
