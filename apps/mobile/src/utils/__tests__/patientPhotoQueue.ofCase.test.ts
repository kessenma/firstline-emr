// The offline photo queue and the two optional fields (a photo of a paper anesthesia record
// names its case and its source). A row that names them is sent with both; a row that does not
// is read and sent exactly as before the fields existed.
import {
  PATIENT_PHOTO_OPERATION,
  drainPatientPhotoQueue,
  parseQueuedPhoto,
  queuedPhotosLine,
  type PhotoQueueDeps,
} from '../patientPhotoQueue';

type Row = { id: string; operation: string; record_id: string; data: string; error: string | null; retry_count: number; created_at: string };

function fakeQueue(rows: Row[]) {
  const state = { rows };
  return {
    state,
    query: jest.fn(async (_sql: string, params: unknown[] = []): Promise<any[]> =>
      state.rows.filter(r => r.operation === params[0]).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    ),
    execute: jest.fn(async (sql: string, params: unknown[] = []): Promise<void> => {
      if (sql.startsWith('DELETE')) state.rows = state.rows.filter(r => !(r.id === params[0] && r.operation === params[1]));
      else if (sql.includes('SET error')) {
        const row = state.rows.find(r => r.id === params[2] && r.operation === params[3]);
        if (row) row.error = params[0] as string;
      }
    }),
  };
}

const row = (id: string, created: string, data: object): Row => ({
  id,
  operation: PATIENT_PHOTO_OPERATION,
  record_id: 'patient-1',
  data: JSON.stringify(data),
  error: null,
  retry_count: 0,
  created_at: created,
});

function deps(db: ReturnType<typeof fakeQueue>, send: PhotoQueueDeps['send']): PhotoQueueDeps {
  return {
    db,
    table: 'offline_queue',
    documentDir: '/docs',
    send,
    fileExists: jest.fn(async () => true),
    removeFile: jest.fn(async () => undefined),
    now: () => '2026-11-05T00:00:00.000Z',
  };
}

describe('a queued photo and the two optional fields', () => {
  it('an ordinary row reads as it always did: no case, no source, not even as empty keys', () => {
    const data = parseQueuedPhoto(JSON.stringify({ file: 'q1.jpg', fileName: 'a.jpg' }));
    expect(data).toEqual({ file: 'q1.jpg', localUri: undefined, fileName: 'a.jpg' });
    expect(Object.keys(data!).sort()).toEqual(['file', 'fileName', 'localUri']);
    // Fields that are not text, or empty, are not a case or a source.
    const odd = parseQueuedPhoto(JSON.stringify({ file: 'q1.jpg', fileName: 'a.jpg', caseId: 7, source: '' }));
    expect(Object.keys(odd!).sort()).toEqual(['file', 'fileName', 'localUri']);
  });

  it('a row that names its case and source reads with both', () => {
    expect(parseQueuedPhoto(JSON.stringify({ file: 'q1.jpg', fileName: 'a.jpg', caseId: 'case-7', source: 'anesthesia_paper' }))).toEqual({
      file: 'q1.jpg',
      localUri: undefined,
      fileName: 'a.jpg',
      caseId: 'case-7',
      source: 'anesthesia_paper',
    });
  });

  it('sends an ordinary photo with the three arguments it always had, and a named one with both fields', async () => {
    const db = fakeQueue([
      row('q1', '2026-11-01T00:00:00.000Z', { file: 'q1.jpg', fileName: 'a.jpg' }),
      row('q2', '2026-11-02T00:00:00.000Z', { file: 'q2.jpg', fileName: 'page.jpg', caseId: 'case-7', source: 'anesthesia_paper' }),
      row('q3', '2026-11-03T00:00:00.000Z', { localUri: 'file:///tmp/old.jpg', fileName: 'old.jpg' }),
    ]);
    const send = jest.fn(async () => ({ ok: true as const }));
    const summary = await drainPatientPhotoQueue(deps(db, send));
    expect(summary).toEqual({ sent: 3, refused: 0, stoppedEarly: false });
    expect(send.mock.calls).toEqual([
      ['patient-1', 'file:///docs/queued-photos/q1.jpg', 'a.jpg'],
      ['patient-1', 'file:///docs/queued-photos/q2.jpg', 'page.jpg', { caseId: 'case-7', source: 'anesthesia_paper' }],
      ['patient-1', 'file:///tmp/old.jpg', 'old.jpg'],
    ]);
    // Not "three arguments and an undefined fourth": exactly three.
    expect(send.mock.calls[0]).toHaveLength(3);
    expect(send.mock.calls[2]).toHaveLength(3);
    expect(db.state.rows).toEqual([]);
  });

  it('keeps a named photo the server refused, with the server\'s sentence, like any other', async () => {
    const db = fakeQueue([row('q2', '2026-11-02T00:00:00.000Z', { file: 'q2.jpg', fileName: 'page.jpg', caseId: 'case-7', source: 'anesthesia_paper' })]);
    const send = jest.fn(async () => ({ ok: false as const, status: 403, message: 'The server says no, in its own words.' }));
    const summary = await drainPatientPhotoQueue(deps(db, send));
    expect(summary).toEqual({ sent: 0, refused: 1, stoppedEarly: false });
    expect(db.state.rows.map(r => [r.id, r.error])).toEqual([['q2', 'The server says no, in its own words.']]);
    expect(queuedPhotosLine(db.state.rows).refused).toBe("1 photo couldn't be uploaded: The server says no, in its own words.");
  });
});
