// The offline photo queue announces a finished backlog ONCE (one toast line), however many
// runs it took, and never when nothing was waiting.

jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/docs',
  copyFile: jest.fn(async () => undefined),
  exists: jest.fn(async () => true),
  mkdir: jest.fn(async () => undefined),
  unlink: jest.fn(async () => undefined),
}));

jest.mock('../../db/powerSyncSchema', () => ({ TABLES: { OFFLINE_QUEUE: 'offline_queue' } }));

jest.mock('../PatientMediaService', () => {
  const state = { online: true };
  return {
    __state: state,
    sendPatientPhoto: jest.fn(async () =>
      state.online
        ? { ok: true, mediaId: 'm', filePath: 'f' }
        : { ok: false, status: 0, message: 'offline' },
    ),
  };
});

import { drainQueuedPatientPhotos, photoQueueEvents } from '../patientPhotoQueue';
import { PATIENT_PHOTO_OPERATION } from '../../utils/patientPhotoQueue';

const media = jest.requireMock('../PatientMediaService').__state as { online: boolean };

type Row = { id: string; operation: string; record_id: string; data: string; error: string | null; created_at: string };

function fakeDb(rows: Row[]) {
  return {
    rows,
    query: async (sql: string, params: unknown[] = []): Promise<any[]> => {
      const mine = rows.filter(r => r.operation === params[0]);
      if (sql.includes('COUNT(*)')) return [{ n: mine.filter(r => r.error === null).length }];
      return [...mine].sort((a, b) => a.created_at.localeCompare(b.created_at));
    },
    execute: async (sql: string, params: unknown[] = []) => {
      if (sql.startsWith('DELETE')) {
        const i = rows.findIndex(r => r.id === params[0]);
        if (i >= 0) rows.splice(i, 1);
      }
    },
  };
}

const photo = (id: string, created: string): Row => ({
  id,
  operation: PATIENT_PHOTO_OPERATION,
  record_id: 'patient-1',
  data: JSON.stringify({ file: `${id}.jpg`, fileName: `${id}.jpg` }),
  error: null,
  created_at: created,
});

describe('offline photo backlog summary', () => {
  it('one line after the backlog is out, none for empty runs', async () => {
    const lines: string[] = [];
    const stop = photoQueueEvents.onBacklogSent(line => lines.push(line));
    const db = fakeDb([photo('a', '2026-11-01'), photo('b', '2026-11-02'), photo('c', '2026-11-03')]);

    // Offline: nothing goes, nothing is said.
    media.online = false;
    await drainQueuedPatientPhotos(db);
    expect(lines).toEqual([]);

    // Online: all three go in one run, one line.
    media.online = true;
    await drainQueuedPatientPhotos(db);
    expect(lines).toEqual(['Uploaded 3 photos taken offline.']);

    // Later runs with an empty queue say nothing more.
    await drainQueuedPatientPhotos(db);
    await drainQueuedPatientPhotos(db);
    expect(lines).toHaveLength(1);
    stop();
  });
});
