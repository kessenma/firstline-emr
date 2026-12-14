// A phone backup sent to an older server: refused tables are left out and it is sent once more.
import { refusedBackupTables, uploadErrorMessage, uploadWithRefusalRetry, type UploadAnswer } from '../backupUpload';

const OLD_SERVER_400 = {
  message: 'Invalid tables for clinical mode: patient_encounters, patient_observations',
};

describe('refusedBackupTables', () => {
  const sent = ['patients', 'notes', 'patient_encounters', 'patient_observations'];

  it("reads the older server's 400, limited to the tables sent", () => {
    expect(refusedBackupTables(400, OLD_SERVER_400, sent)).toEqual(['patient_encounters', 'patient_observations']);
    expect(refusedBackupTables(400, OLD_SERVER_400, ['patients', 'patient_encounters'])).toEqual(['patient_encounters']);
    expect(
      refusedBackupTables(400, { message: 'Invalid tables for full_migration mode: users' }, ['users', 'notes']),
    ).toEqual(['users']);
  });

  it('ignores other answers', () => {
    expect(refusedBackupTables(500, OLD_SERVER_400, sent)).toEqual([]);
    expect(refusedBackupTables(400, { message: 'Missing required fields: file, tables, totalRecords' }, sent)).toEqual([]);
    expect(refusedBackupTables(400, null, sent)).toEqual([]);
    expect(refusedBackupTables(400, { message: 42 }, sent)).toEqual([]);
  });
});

describe('uploadWithRefusalRetry', () => {
  const tables = ['patients', 'notes', 'patient_encounters', 'patient_observations'];
  const ok: UploadAnswer = { status: 200, ok: true, body: { ok: true } };
  const refused: UploadAnswer = { status: 400, ok: false, body: OLD_SERVER_400 };

  it('sends once when the server takes it', async () => {
    const send = jest.fn(async () => ok);
    await expect(uploadWithRefusalRetry(tables, send)).resolves.toEqual({ answer: ok, sentTables: tables, leftOut: [] });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('leaves the refused tables out and sends once more', async () => {
    const send = jest.fn(async (t: string[]) => (t.includes('patient_encounters') ? refused : ok));
    const out = await uploadWithRefusalRetry(tables, send);
    expect(send.mock.calls.map((c) => c[0])).toEqual([tables, ['patients', 'notes']]);
    expect(out).toEqual({
      answer: ok,
      sentTables: ['patients', 'notes'],
      leftOut: ['patient_encounters', 'patient_observations'],
    });
  });

  it('tries only once more, even if the second answer refuses again', async () => {
    const again: UploadAnswer = { status: 400, ok: false, body: { message: 'Invalid tables for clinical mode: notes' } };
    const send = jest.fn(async (t: string[]) => (t.length === 4 ? refused : again));
    const out = await uploadWithRefusalRetry(tables, send);
    expect(send).toHaveBeenCalledTimes(2);
    expect(out.answer).toBe(again);
    expect(uploadErrorMessage(out.answer)).toBe('Invalid tables for clinical mode: notes');
  });

  it("doesn't retry other failures or when nothing would be left", async () => {
    const down: UploadAnswer = { status: 503, ok: false, body: {} };
    const send = jest.fn(async () => down);
    const out = await uploadWithRefusalRetry(tables, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(uploadErrorMessage(out.answer)).toBe('Upload failed (503)');

    const onlyRefused = jest.fn(async () => refused);
    await uploadWithRefusalRetry(['patient_encounters'], onlyRefused);
    expect(onlyRefused).toHaveBeenCalledTimes(1);
  });
});
