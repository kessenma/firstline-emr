import {
  EMPTY_PHOTO_TALLY,
  PATIENT_PHOTO_OPERATION,
  afterPhotoDrain,
  countWaitingPhotos,
  discardRefusedPatientPhotos,
  photoUploadSummary,
  drainPatientPhotoQueue,
  fsPath,
  parseQueuedPhoto,
  queuedPhotoFile,
  queuedPhotosLine,
  type PhotoQueueDeps,
} from '../patientPhotoQueue';

type Row = {
  id: string;
  operation: string;
  record_id: string;
  data: string;
  error: string | null;
  retry_count: number;
  created_at: string;
};

/** A tiny offline_queue: answers the queries the drain makes, shared with other features. */
function fakeQueue(initial: Row[]) {
  const state: { rows: Row[] } = { rows: initial };
  const db = {
    get rows(): Row[] {
      return state.rows;
    },
    set rows(next: Row[]) {
      state.rows = next;
    },
    query: jest.fn(async (sql: string, params: unknown[] = []): Promise<any[]> => {
      let out: Row[] = state.rows.filter(r => r.operation === params[0]);
      if (sql.includes('COUNT(*)')) return [{ n: out.filter(r => r.error === null).length }];
      if (sql.includes('record_id = ?')) out = out.filter(r => r.record_id === params[1]);
      if (sql.includes('error IS NOT NULL')) out = out.filter(r => r.error !== null);
      return [...out].sort((a, b) => a.created_at.localeCompare(b.created_at));
    }),
    execute: jest.fn(async (sql: string, params: unknown[] = []): Promise<void> => {
      if (sql.startsWith('DELETE')) {
        state.rows = state.rows.filter(r => !(r.id === params[0] && r.operation === params[1]));
      } else if (sql.includes('SET error')) {
        const row = state.rows.find(r => r.id === params[2] && r.operation === params[3]);
        if (row) row.error = params[0] as string;
      } else if (sql.includes('retry_count')) {
        const row = state.rows.find(r => r.id === params[1] && r.operation === params[2]);
        if (row) row.retry_count += 1;
      }
    }),
  };
  return db;
}

const photoRow = (id: string, patient: string, created: string, data: object, error: string | null = null): Row => ({
  id,
  operation: PATIENT_PHOTO_OPERATION,
  record_id: patient,
  data: JSON.stringify(data),
  error,
  retry_count: 0,
  created_at: created,
});

const telegramRow: Row = {
  id: 'tg-1',
  operation: 'send_telegram_message',
  record_id: 'chat-1',
  data: '{"text":"hi"}',
  error: null,
  retry_count: 0,
  created_at: '2026-11-01T00:00:00.000Z',
};

function deps(db: ReturnType<typeof fakeQueue>, over: Partial<PhotoQueueDeps> = {}): PhotoQueueDeps {
  return {
    db,
    table: 'offline_queue',
    documentDir: '/docs',
    send: jest.fn(async () => ({ ok: true as const })),
    fileExists: jest.fn(async () => true),
    removeFile: jest.fn(async () => undefined),
    now: () => '2026-11-05T00:00:00.000Z',
    ...over,
  };
}

describe('drainPatientPhotoQueue (ST-9)', () => {
  it('sends queued photos oldest first from the app copy, removes rows and copies', async () => {
    const db = fakeQueue([
      photoRow('q2', 'p1', '2026-11-02T00:00:00.000Z', { file: 'q2.jpg', fileName: 'b.jpg' }),
      photoRow('q1', 'p2', '2026-11-01T00:00:00.000Z', { file: 'q1.jpg', fileName: 'a.jpg' }),
      telegramRow,
    ]);
    const d = deps(db);
    const summary = await drainPatientPhotoQueue(d);
    expect(summary).toEqual({ sent: 2, refused: 0, stoppedEarly: false });
    expect((d.send as jest.Mock).mock.calls).toEqual([
      ['p2', 'file:///docs/queued-photos/q1.jpg', 'a.jpg'],
      ['p1', 'file:///docs/queued-photos/q2.jpg', 'b.jpg'],
    ]);
    expect(d.removeFile).toHaveBeenCalledWith('/docs/queued-photos/q1.jpg');
    // Other features' queued items are never read or touched
    expect(db.rows).toEqual([telegramRow]);
  });

  it('stops at the first photo without an answer and keeps it and the rest', async () => {
    const db = fakeQueue([
      photoRow('q1', 'p1', '2026-11-01T00:00:00.000Z', { file: 'q1.jpg', fileName: 'a.jpg' }),
      photoRow('q2', 'p1', '2026-11-02T00:00:00.000Z', { file: 'q2.jpg', fileName: 'b.jpg' }),
    ]);
    const send = jest.fn(async () => ({ ok: false as const, status: 503, message: 'down' }));
    const summary = await drainPatientPhotoQueue(deps(db, { send }));
    expect(summary.stoppedEarly).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    expect(db.rows.map(r => [r.id, r.retry_count, r.error])).toEqual([
      ['q1', 1, null],
      ['q2', 0, null],
    ]);
  });

  it('treats an expired session (401) as try again later, not a refusal', async () => {
    const db = fakeQueue([photoRow('q1', 'p1', '2026-11-01T00:00:00.000Z', { file: 'q1.jpg', fileName: 'a.jpg' })]);
    const send = jest.fn(async () => ({ ok: false as const, status: 401, message: 'Unauthorized' }));
    const summary = await drainPatientPhotoQueue(deps(db, { send }));
    expect(summary).toEqual({ sent: 0, refused: 0, stoppedEarly: true });
    expect(db.rows[0].error).toBeNull();
  });

  it('marks a refused photo with the server sentence, keeps it and goes on', async () => {
    const db = fakeQueue([
      photoRow('q1', 'p1', '2026-11-01T00:00:00.000Z', { file: 'q1.jpg', fileName: 'a.jpg' }),
      photoRow('q2', 'p2', '2026-11-02T00:00:00.000Z', { file: 'q2.jpg', fileName: 'b.jpg' }),
    ]);
    const send = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 403, message: 'No access to this chart' })
      .mockResolvedValueOnce({ ok: true });
    const d = deps(db, { send });
    const summary = await drainPatientPhotoQueue(d);
    expect(summary).toEqual({ sent: 1, refused: 1, stoppedEarly: false });
    expect(db.rows).toEqual([expect.objectContaining({ id: 'q1', error: 'No access to this chart' })]);
    expect(d.removeFile).not.toHaveBeenCalledWith('/docs/queued-photos/q1.jpg');

    // A second run skips it until it is discarded
    send.mockClear();
    await drainPatientPhotoQueue(d);
    expect(send).not.toHaveBeenCalled();
  });

  it('says so when the photo file is gone, without sending', async () => {
    const db = fakeQueue([photoRow('q1', 'p1', '2026-11-01T00:00:00.000Z', { localUri: 'file:///tmp/gone.jpg', fileName: 'a.jpg' })]);
    const d = deps(db, { fileExists: jest.fn(async () => false) });
    await drainPatientPhotoQueue(d);
    expect(d.send).not.toHaveBeenCalled();
    expect(db.rows[0].error).toBe('The photo is no longer on this phone.');
  });

  it('sends rows queued before the fix from their old address', async () => {
    const db = fakeQueue([photoRow('q1', 'p1', '2026-11-01T00:00:00.000Z', { localUri: 'file:///tmp/a.jpg', fileName: 'a.jpg' })]);
    const d = deps(db);
    await drainPatientPhotoQueue(d);
    expect(d.send).toHaveBeenCalledWith('p1', 'file:///tmp/a.jpg', 'a.jpg');
    expect(d.removeFile).not.toHaveBeenCalled();
  });
});

describe('discardRefusedPatientPhotos', () => {
  it("removes one patient's refused photos only", async () => {
    const db = fakeQueue([
      photoRow('q1', 'p1', '2026-11-01T00:00:00.000Z', { file: 'q1.jpg', fileName: 'a.jpg' }, 'refused'),
      photoRow('q2', 'p1', '2026-11-02T00:00:00.000Z', { file: 'q2.jpg', fileName: 'b.jpg' }),
      photoRow('q3', 'p2', '2026-11-03T00:00:00.000Z', { file: 'q3.jpg', fileName: 'c.jpg' }, 'refused'),
      telegramRow,
    ]);
    const d = deps(db);
    await discardRefusedPatientPhotos(d, 'p1');
    expect(db.rows.map(r => r.id)).toEqual(['q2', 'q3', 'tg-1']);
    expect(d.removeFile).toHaveBeenCalledWith('/docs/queued-photos/q1.jpg');
  });
});

describe('helpers', () => {
  it('names the copy after the queue row with the original extension', () => {
    expect(queuedPhotoFile('queue-patient-photo-1-ab', 'IMG.HEIC')).toBe('queue-patient-photo-1-ab.heic');
    expect(queuedPhotoFile('q/../x', 'noext')).toBe('qx.jpg');
  });

  it('reads old and new rows, refuses broken ones', () => {
    expect(parseQueuedPhoto('{"file":"q.jpg","fileName":"a.jpg"}')).toEqual({ file: 'q.jpg', localUri: undefined, fileName: 'a.jpg' });
    expect(parseQueuedPhoto('{"localUri":"file:///x.jpg"}')).toMatchObject({ localUri: 'file:///x.jpg', fileName: 'photo.jpg' });
    expect(parseQueuedPhoto('{"fileName":"a.jpg"}')).toBeNull();
    expect(parseQueuedPhoto('not json')).toBeNull();
  });

  it('strips file:// for the file system', () => {
    expect(fsPath('file:///docs/My%20photo.jpg')).toBe('/docs/My photo.jpg');
    expect(fsPath('content://media/1')).toBe('content://media/1');
  });

  it("words the chart's line", () => {
    expect(queuedPhotosLine([])).toEqual({ waiting: null, refused: null });
    expect(queuedPhotosLine([{ error: null }, { error: null }, { error: 'No access' }])).toEqual({
      waiting: '2 photos will upload when the phone is online',
      refused: "1 photo couldn't be uploaded: No access",
    });
  });
});

describe('one summary when a backlog has gone out', () => {
  it('says nothing per photo, then one line once nothing waits', async () => {
    const db = fakeQueue([
      photoRow('q1', 'p1', '2026-11-01T00:00:00.000Z', { file: 'q1.jpg', fileName: 'a.jpg' }),
      photoRow('q2', 'p1', '2026-11-02T00:00:00.000Z', { file: 'q2.jpg', fileName: 'b.jpg' }),
      photoRow('q3', 'p2', '2026-11-03T00:00:00.000Z', { file: 'q3.jpg', fileName: 'c.jpg' }),
      telegramRow,
    ]);
    // First run: one photo goes out, then the connection drops.
    let calls = 0;
    const flaky = jest.fn(async () =>
      ++calls === 1 ? { ok: true as const } : { ok: false as const, status: 0, message: 'offline' },
    );
    const run1 = await drainPatientPhotoQueue(deps(db, { send: flaky }));
    const step1 = afterPhotoDrain(EMPTY_PHOTO_TALLY, run1, await countWaitingPhotos(db, 'offline_queue'));
    expect(step1.summary).toBeNull();
    expect(step1.tally).toEqual({ sent: 1, refused: 0 });

    // A minute later: the rest goes out. One line for all three.
    const run2 = await drainPatientPhotoQueue(deps(db));
    const step2 = afterPhotoDrain(step1.tally, run2, await countWaitingPhotos(db, 'offline_queue'));
    expect(step2.summary).toBe('Uploaded 3 photos taken offline.');
    expect(step2.tally).toEqual(EMPTY_PHOTO_TALLY);

    // The next run finds nothing: no backlog, nothing to say.
    const run3 = await drainPatientPhotoQueue(deps(db));
    expect(afterPhotoDrain(step2.tally, run3, await countWaitingPhotos(db, 'offline_queue')).summary).toBeNull();
    // The other feature's row was never counted or touched.
    expect(db.rows).toEqual([telegramRow]);
  });

  it('refused photos are counted in the same line; they no longer wait', async () => {
    const db = fakeQueue([
      photoRow('q1', 'p1', '2026-11-01T00:00:00.000Z', { file: 'q1.jpg', fileName: 'a.jpg' }),
      photoRow('q2', 'p1', '2026-11-02T00:00:00.000Z', { file: 'q2.jpg', fileName: 'b.jpg' }),
    ]);
    let calls = 0;
    const send = jest.fn(async () =>
      ++calls === 1 ? { ok: true as const } : { ok: false as const, status: 413, message: 'Too large' },
    );
    const run = await drainPatientPhotoQueue(deps(db, { send }));
    expect(await countWaitingPhotos(db, 'offline_queue')).toBe(0);
    expect(afterPhotoDrain(EMPTY_PHOTO_TALLY, run, 0).summary).toBe(
      "Uploaded 1 photo taken offline. 1 photo couldn't be uploaded: see the patient's chart.",
    );
  });

  it('wording', () => {
    expect(photoUploadSummary({ sent: 0, refused: 0 })).toBeNull();
    expect(photoUploadSummary({ sent: 1, refused: 0 })).toBe('Uploaded 1 photo taken offline.');
    expect(photoUploadSummary({ sent: 0, refused: 2 })).toBe(
      "2 photos couldn't be uploaded: see the patient's chart.",
    );
  });
});
