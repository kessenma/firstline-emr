// Adding a photo of a paper anesthesia record to a case (services/paperPages.ts): what goes to
// the server, what waits in the queue, and what a refusal looks like. The real sender and the
// real queue run here; the camera, the file system, the token and the network are stand-ins.
// Made-up ids only.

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

jest.mock('react-native-image-picker', () => ({ launchCamera: jest.fn(), launchImageLibrary: jest.fn() }));

jest.mock('../../db/powerSyncSchema', () => ({ TABLES: { OFFLINE_QUEUE: 'offline_queue', MEDIA_CACHE: 'media_cache' } }));

jest.mock('../../config', () => ({
  getApiUrl: (path: string) => `https://emr.example.org/api${path}`,
}));

jest.mock('../../utils/storage', () => ({ getStoredToken: jest.fn(async () => 'token-1') }));

jest.mock('../OrgProfileService', () => ({ orgProfileStore: { isDemo: jest.fn(() => false) } }));

import { readFileSync } from 'fs';
import { join } from 'path';
import { Alert } from 'react-native';
import { unlink } from '@dr.pogodin/react-native-fs';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { PAPER_PAGE_SOURCE } from '@firstline/shared/anesthesia';
import { installRecordingFormData, partsOf } from '../../testing/recordingFormData';
import { queuedPaperPagesOf } from '../../utils/anesthesia/paperPages';
import { PATIENT_PHOTO_OPERATION } from '../../utils/patientPhotoQueue';
import { orgProfileStore } from '../OrgProfileService';
import { addPaperPage, discardRefusedPaperPages, paperPageAddresses, pickPaperPagePhotos, queuedPaperPageUri } from '../paperPages';
import { clearMediaMemoryCache } from '../MediaService';
import { drainQueuedPatientPhotos } from '../patientPhotoQueue';

type Row = { id: string; operation: string; table_name: string; record_id: string; data: string; error: string | null; retry_count: number; created_at: string };

/** A tiny offline_queue (and an empty media cache) that takes the services' own SQL. */
function fakeDb(initial: Row[] = []) {
  const rows: Row[] = [...initial];
  return {
    rows,
    query: async (sql: string, params: unknown[] = []): Promise<any[]> => {
      if (sql.includes('media_cache')) return [];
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

const PHOTO = { uri: 'file:///tmp/camera/page.jpg', fileName: 'page.jpg' };
const stored = { filePath: 'prod/patient-media/page.jpg', signedUrl: 'https://files.example.org/page', mediaId: 'media-9' };
const answers = (status: number, body: object) =>
  status === 200 ? { ok: true, status, json: async () => body } : { ok: false, status, text: async () => JSON.stringify(body) };

let restoreFormData: () => void;
let fetchMock: jest.Mock;
let alert: jest.SpyInstance;

beforeAll(() => {
  restoreFormData = installRecordingFormData();
});

afterAll(() => restoreFormData());

beforeEach(() => {
  jest.clearAllMocks();
  clearMediaMemoryCache();
  (orgProfileStore.isDemo as jest.Mock).mockReturnValue(false);
  fetchMock = jest.fn(async () => answers(200, stored));
  (globalThis as any).fetch = fetchMock;
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe('adding a paper page with a connection', () => {
  it('sends the file with its source and its case, and hands back the page to show', async () => {
    const db = fakeDb();
    const done = await addPaperPage({ db, patientId: 'patient-1', caseId: 'case-7', photo: PHOTO, online: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://emr.example.org/api/patient/patient-1/upload-photo');
    expect(partsOf(init.body)).toEqual([
      { fieldName: 'file', uri: PHOTO.uri, type: 'image/jpeg', name: 'page.jpg' },
      { fieldName: 'source', string: PAPER_PAGE_SOURCE },
      { fieldName: 'caseId', string: 'case-7' },
    ]);
    expect(done).toMatchObject({
      kind: 'uploaded',
      signedUrl: stored.signedUrl,
      page: { id: 'media-9', url: stored.filePath, source: PAPER_PAGE_SOURCE, caseId: 'case-7', contentType: 'image/jpeg' },
    });
    expect(db.rows).toEqual([]);
  });

  it('shows what the server refuses with the server\'s sentence, and queues nothing', async () => {
    const db = fakeDb();
    for (const [status, sentence] of [
      [403, 'The server says no, in its own words.'],
      [404, 'Not Found'],
      [400, 'Invalid request'],
    ] as const) {
      fetchMock.mockResolvedValueOnce(answers(status, { error: sentence, code: 'x' }));
      expect(await addPaperPage({ db, patientId: 'patient-1', caseId: 'case-7', photo: PHOTO, online: true })).toEqual({ kind: 'refused', message: sentence });
    }
    expect(db.rows).toEqual([]);
  });

  it('keeps the page in the queue when the server gives no answer, is down, or the session ran out', async () => {
    for (const fail of [
      () => fetchMock.mockRejectedValueOnce(new Error('Network request failed')),
      () => fetchMock.mockResolvedValueOnce(answers(503, { error: 'down' })),
      () => fetchMock.mockResolvedValueOnce(answers(401, { error: 'Unauthorized' })),
    ]) {
      const db = fakeDb();
      fail();
      expect(await addPaperPage({ db, patientId: 'patient-1', caseId: 'case-7', photo: PHOTO, online: true })).toEqual({ kind: 'waiting' });
      expect(db.rows).toHaveLength(1);
      expect(JSON.parse(db.rows[0].data)).toMatchObject({ fileName: 'page.jpg', caseId: 'case-7', source: PAPER_PAGE_SOURCE });
    }
  });

  it('on a demo sends nothing and queues nothing', async () => {
    (orgProfileStore.isDemo as jest.Mock).mockReturnValue(true);
    const db = fakeDb();
    const done = await addPaperPage({ db, patientId: 'patient-1', caseId: 'case-7', photo: PHOTO, online: true });
    expect(done.kind).toBe('refused');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.rows).toEqual([]);
  });
});

describe('adding a paper page without a connection', () => {
  it('asks the server nothing, waits in the queue with its case, and uploads later with it', async () => {
    const db = fakeDb();
    expect(await addPaperPage({ db, patientId: 'patient-1', caseId: 'case-7', photo: PHOTO, online: false })).toEqual({ kind: 'waiting' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.rows.map(r => [r.operation, r.record_id])).toEqual([[PATIENT_PHOTO_OPERATION, 'patient-1']]);

    // The panel reads it as a page of this case that waits, with a picture from the phone's copy.
    const mine = queuedPaperPagesOf(db.rows, 'case-7');
    expect(mine.waiting).toHaveLength(1);
    expect(mine.waitingLine).toBe('1 photo will upload when the phone is online');
    expect(queuedPaperPageUri(mine.waiting[0])).toBe(`file:///docs/queued-photos/${db.rows[0].id}.jpg`);
    expect(queuedPaperPagesOf(db.rows, 'case-8').waiting).toEqual([]);

    // Online again: the queue's own drain sends it, with the case.
    expect(await drainQueuedPatientPhotos(db)).toEqual({ sent: 1, refused: 0, stoppedEarly: false });
    const [, init] = fetchMock.mock.calls[0];
    expect(partsOf(init.body).slice(1)).toEqual([
      { fieldName: 'source', string: PAPER_PAGE_SOURCE },
      { fieldName: 'caseId', string: 'case-7' },
    ]);
    expect(db.rows).toEqual([]);
  });
});

describe('a page the server refused later', () => {
  it('is discarded by itself: its row and its copy, and no other row of the shared queue', async () => {
    const photoRow = (id: string, data: object, error: string | null): Row => ({
      id,
      operation: PATIENT_PHOTO_OPERATION,
      table_name: 'patient_media',
      record_id: 'patient-1',
      data: JSON.stringify(data),
      error,
      retry_count: 0,
      created_at: `2026-12-29T14:0${id.slice(1)}:00.000Z`,
    });
    const db = fakeDb([
      photoRow('q1', { file: 'q1.jpg', fileName: 'page.jpg', caseId: 'case-7', source: PAPER_PAGE_SOURCE }, 'Not Found'),
      photoRow('q2', { file: 'q2.jpg', fileName: 'page.jpg', caseId: 'case-7', source: PAPER_PAGE_SOURCE }, null),
      photoRow('q3', { file: 'q3.jpg', fileName: 'shot.jpg' }, 'No access to this chart'),
      { ...photoRow('q4', { text: 'hi' }, 'refused'), operation: 'send_telegram_message' },
    ]);
    const mine = queuedPaperPagesOf(db.rows, 'case-7');
    // Handed everything of the case, it still removes only what the server refused.
    await discardRefusedPaperPages(db, [...mine.refused, ...mine.waiting]);
    expect(db.rows.map(r => r.id)).toEqual(['q2', 'q3', 'q4']);
    expect((unlink as jest.Mock).mock.calls).toEqual([['/docs/queued-photos/q1.jpg']]);
  });
});

describe('an address to show a stored page from', () => {
  const page = { id: 'media-9', url: stored.filePath, uploadedAt: '2026-12-29T14:20:00.000Z', contentType: 'image/jpeg', source: PAPER_PAGE_SOURCE, caseId: 'case-7' };

  it('without a connection and without a cached copy there is none, and the server is not asked', async () => {
    expect(await paperPageAddresses(page, fakeDb(), false)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('with a connection asks for the page and a reduced copy for the list', async () => {
    fetchMock.mockImplementation(async (url: string) => answers(200, { signedUrl: url.includes('variant=thumb') ? 'https://files.example.org/thumb' : 'https://files.example.org/full' }));
    expect(await paperPageAddresses(page, fakeDb(), true)).toEqual({ uri: 'https://files.example.org/full', thumb: 'https://files.example.org/thumb' });
    // A PDF has no reduced copy to ask for.
    fetchMock.mockClear();
    expect(await paperPageAddresses({ ...page, url: 'prod/patient-media/scan.pdf', contentType: 'application/pdf' }, fakeDb(), true)).toEqual({
      uri: 'https://files.example.org/full',
      thumb: 'https://files.example.org/full',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows the page itself in the list when the server has no reduced copy', async () => {
    fetchMock.mockImplementation(async (url: string) => answers(200, { signedUrl: url.includes('variant=thumb') ? null : 'https://files.example.org/full' }));
    expect(await paperPageAddresses(page, fakeDb(), true)).toEqual({ uri: 'https://files.example.org/full', thumb: 'https://files.example.org/full' });
  });

  // Found on the simulator, where jest cannot look: the release bundle's minifier folds "answer
  // null early, await, answer an object" into one condition with the awaited value inside the
  // object, and the phone's JS engine hands that object back without its fields. Every stored
  // page then drew as an empty box. Node runs the same text correctly, so this reads the source.
  it('awaits nothing once it has the page\'s own address, so no answer is built around an awaited value', () => {
    const source = readFileSync(join(__dirname, '..', 'paperPages.ts'), 'utf8');
    const start = source.indexOf('export async function paperPageAddresses');
    const body = source.slice(start, source.indexOf('\n}\n', start));
    const [before, after] = body.split('const uri = await getSignedUrl(page.url);');
    expect(before).toContain('await getCachedMedia(page.url, db)');
    expect(after).toBeDefined();
    expect(after).toContain("getSignedUrl(page.url, { variant: 'thumb' }).then(");
    expect(after).not.toMatch(/\bawait\b/);
    // And no object in the whole function has an awaited value written into it.
    expect(body).not.toMatch(/\{[^{}]*\bawait\b[^{}]*\}/);
  });
});

describe('picking the photo', () => {
  it('opens the camera or the library, as asked, and names what was picked', async () => {
    (launchCamera as jest.Mock).mockResolvedValue({ assets: [{ uri: 'file:///tmp/a.jpg', fileName: 'a.jpg', fileSize: 1000 }] });
    (launchImageLibrary as jest.Mock).mockResolvedValue({ assets: [{ uri: 'file:///tmp/b.jpg', fileName: 'b.jpg' }, { uri: 'file:///tmp/c.jpg' }, {}] });
    expect(await pickPaperPagePhotos('camera')).toEqual([{ uri: 'file:///tmp/a.jpg', fileName: 'a.jpg' }]);
    expect(launchImageLibrary).not.toHaveBeenCalled();
    const picked = await pickPaperPagePhotos('library');
    expect(picked.map(p => p.uri)).toEqual(['file:///tmp/b.jpg', 'file:///tmp/c.jpg']);
    expect(picked[1].fileName).toMatch(/^paper_page_\d+_2\.jpg$/);
    expect(alert).not.toHaveBeenCalled();
  });

  it('hands back nothing when the person backs out, the phone refuses, or a photo is too large', async () => {
    (launchCamera as jest.Mock).mockResolvedValueOnce({ didCancel: true });
    expect(await pickPaperPagePhotos('camera')).toEqual([]);
    expect(alert).not.toHaveBeenCalled();
    (launchCamera as jest.Mock).mockResolvedValueOnce({ errorCode: 'camera_unavailable' });
    expect(await pickPaperPagePhotos('camera')).toEqual([]);
    expect(alert).toHaveBeenLastCalledWith('Error', 'Failed to take photo. Please try again.');
    (launchImageLibrary as jest.Mock).mockResolvedValueOnce({ assets: [{ uri: 'file:///tmp/big.jpg', fileSize: 6 * 1024 * 1024 }] });
    expect(await pickPaperPagePhotos('library')).toEqual([]);
    expect(alert).toHaveBeenLastCalledWith('File Too Large', 'Please select images smaller than 5MB each.');
  });
});
