// From the queue to the request: a photo queued with its case and source (a photo of a paper
// anesthesia record) reaches the upload call with both, and a photo queued without them is
// stored and sent exactly as before the two fields existed. The real sender runs here; only
// the file system, the token and the network are stand-ins.

jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/docs',
  CachesDirectoryPath: '/caches',
  TemporaryDirectoryPath: '/tmp',
  copyFile: jest.fn(async () => undefined),
  exists: jest.fn(async () => true),
  mkdir: jest.fn(async () => undefined),
  readDir: jest.fn(async () => []),
  unlink: jest.fn(async () => undefined),
}));

jest.mock('../../db/powerSyncSchema', () => ({ TABLES: { OFFLINE_QUEUE: 'offline_queue' } }));

jest.mock('../../config', () => ({
  getApiUrl: (path: string) => `https://emr.example.org/api${path}`,
}));

jest.mock('../../utils/storage', () => ({ getStoredToken: jest.fn(async () => 'token-1') }));

jest.mock('../MediaService', () => ({ getSignedUrl: jest.fn(), fetchMedia: jest.fn() }));

jest.mock('../OrgProfileService', () => ({ orgProfileStore: { isDemo: jest.fn(() => false) } }));

import { installRecordingFormData, partsOf } from '../../testing/recordingFormData';
import { PATIENT_PHOTO_OPERATION } from '../../utils/patientPhotoQueue';
import { drainQueuedPatientPhotos, photoQueueEvents, queuePatientPhoto } from '../patientPhotoQueue';

type Row = { id: string; operation: string; table_name: string; record_id: string; data: string; error: string | null; retry_count: number; created_at: string };

/** A tiny offline_queue that takes the service's own INSERT and answers its queries. */
function fakeDb() {
  const rows: Row[] = [];
  return {
    rows,
    query: async (sql: string, params: unknown[] = []): Promise<any[]> => {
      const mine = rows.filter(r => r.operation === params[0]);
      if (sql.includes('COUNT(*)')) return [{ n: mine.filter(r => r.error === null).length }];
      return [...mine].sort((a, b) => a.created_at.localeCompare(b.created_at));
    },
    execute: async (sql: string, params: unknown[] = []) => {
      if (sql.startsWith('INSERT')) {
        const [id, operation, table_name, record_id, data, retry_count, created_at] = params as [string, string, string, string, string, number, string];
        rows.push({ id, operation, table_name, record_id, data, retry_count, created_at, error: null });
      } else if (sql.startsWith('DELETE')) {
        const i = rows.findIndex(r => r.id === params[0] && r.operation === params[1]);
        if (i >= 0) rows.splice(i, 1);
      } else if (sql.includes('SET error')) {
        const row = rows.find(r => r.id === params[2] && r.operation === params[3]);
        if (row) row.error = params[0] as string;
      }
    },
  };
}

let restoreFormData: () => void;
let fetchMock: jest.Mock;

beforeAll(() => {
  restoreFormData = installRecordingFormData();
});

afterAll(() => restoreFormData());

beforeEach(() => {
  fetchMock = jest.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ filePath: 'prod/patient-media/x.jpg', signedUrl: 'https://files.example.org/x', mediaId: 'media-1' }),
  }));
  (globalThis as any).fetch = fetchMock;
});

describe('a queued ordinary photo', () => {
  it('is stored and sent as before: a row of two fields, a request of one part', async () => {
    const db = fakeDb();
    await queuePatientPhoto(db, 'patient-1', 'file:///tmp/camera/shot.jpg', 'shot.jpg');

    expect(db.rows).toHaveLength(1);
    const stored = db.rows[0];
    expect([stored.operation, stored.table_name, stored.record_id]).toEqual([PATIENT_PHOTO_OPERATION, 'patient_media', 'patient-1']);
    // The stored text itself, character for character: the copy's name and the name to send.
    const file = `${stored.id}.jpg`;
    expect(stored.data).toBe(`{"file":"${file}","fileName":"shot.jpg"}`);

    await drainQueuedPatientPhotos(db);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://emr.example.org/api/patient/patient-1/upload-photo');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ Authorization: 'Bearer token-1' });
    expect(partsOf(init.body)).toEqual([
      { fieldName: 'file', uri: `file:///docs/queued-photos/${file}`, type: 'image/jpeg', name: 'shot.jpg' },
    ]);
    expect(db.rows).toEqual([]);
  });
});

describe('a queued photo that names its case and source', () => {
  it('keeps both on its row and sends both with the file, later', async () => {
    const db = fakeDb();
    const uploaded: unknown[] = [];
    const stop = photoQueueEvents.onUploaded(photo => uploaded.push(photo));

    // No connection: the photo waits, with its case.
    fetchMock.mockRejectedValue(new Error('Network request failed'));
    await queuePatientPhoto(db, 'patient-1', 'file:///tmp/camera/page.jpg', 'page.jpg', { caseId: 'case-7', source: 'anesthesia_paper' });
    const file = `${db.rows[0].id}.jpg`;
    expect(db.rows[0].data).toBe(`{"file":"${file}","fileName":"page.jpg","caseId":"case-7","source":"anesthesia_paper"}`);
    expect(await drainQueuedPatientPhotos(db)).toEqual({ sent: 0, refused: 0, stoppedEarly: true });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0].error).toBeNull();

    // Back online: it goes out with the file, the source and the case.
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ filePath: 'prod/patient-media/page.jpg', signedUrl: 'https://files.example.org/page', mediaId: 'media-9' }),
    });
    expect(await drainQueuedPatientPhotos(db)).toEqual({ sent: 1, refused: 0, stoppedEarly: false });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://emr.example.org/api/patient/patient-1/upload-photo');
    expect(partsOf(init.body)).toEqual([
      { fieldName: 'file', uri: `file:///docs/queued-photos/${file}`, type: 'image/jpeg', name: 'page.jpg' },
      { fieldName: 'source', string: 'anesthesia_paper' },
      { fieldName: 'caseId', string: 'case-7' },
    ]);
    expect(db.rows).toEqual([]);
    expect(uploaded).toEqual([{ patientId: 'patient-1', id: 'media-9', url: 'prod/patient-media/page.jpg' }]);
    stop();
  });

  it('keeps a page the server refuses, with the server\'s sentence', async () => {
    const db = fakeDb();
    fetchMock.mockResolvedValue({ ok: false, status: 404, text: async () => JSON.stringify({ error: 'Not Found', code: 'not_found' }) });
    await queuePatientPhoto(db, 'patient-1', 'file:///tmp/camera/page.jpg', 'page.jpg', { caseId: 'case-7', source: 'anesthesia_paper' });
    expect(await drainQueuedPatientPhotos(db)).toEqual({ sent: 0, refused: 1, stoppedEarly: false });
    expect(db.rows.map(r => r.error)).toEqual(['Not Found']);
  });
});
