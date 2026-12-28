import { buildDraftRequest, sendDraftRequest } from '../draftUpload';
import { UploadRetryError } from '../uploadRoutes';
import { UploadRefusedError } from '../uploadOutcome';

const draft = { version: 1, baseAt: '2026-12-28T16:00:00.000Z', cases: {}, assignments: {} };
const row = { mission_id: 'm1', day: '2026-12-29', data: JSON.stringify(draft) };

describe('draft upload: the request', () => {
  it('sends the whole local draft with PUT /my-cases/drafts, also for a PATCH', () => {
    for (const op of ['PUT', 'PATCH']) {
      expect(buildDraftRequest(op, { localRow: row, opData: { edited_at: 'x' }, seenEditedAt: '2026-12-28T15:00:00.000Z' })).toEqual({
        kind: 'request',
        method: 'PUT',
        path: '/my-cases/drafts',
        body: { missionId: 'm1', day: '2026-12-29', data: draft, editedOn: 'phone', seenEditedAt: '2026-12-28T15:00:00.000Z' },
      });
    }
  });

  it('leaves seenEditedAt out for a draft the phone started', () => {
    const plan = buildDraftRequest('PUT', { localRow: { ...row, mission_id: null }, seenEditedAt: null });
    expect(plan).toMatchObject({ kind: 'request', body: { missionId: null } });
    expect((plan as { body: Record<string, unknown> }).body).not.toHaveProperty('seenEditedAt');
  });

  it('discards on a local delete, with the day kept in the seen table', () => {
    expect(buildDraftRequest('DELETE', { localRow: null, seenEditedAt: null, discardOf: { missionId: 'm1', day: '2026-12-29' } })).toEqual({
      kind: 'request',
      method: 'POST',
      path: '/my-cases/drafts/discard',
      body: { missionId: 'm1', day: '2026-12-29' },
    });
    expect(buildDraftRequest('DELETE', { localRow: null, seenEditedAt: null }).kind).toBe('skip');
  });

  it('skips a row without a day or readable data', () => {
    expect(buildDraftRequest('PUT', { localRow: { ...row, data: '{not json' }, seenEditedAt: null }).kind).toBe('skip');
    expect(buildDraftRequest('PATCH', { localRow: null, seenEditedAt: null }).kind).toBe('skip');
  });
});

describe('draft upload: the answer', () => {
  const plan = buildDraftRequest('PUT', { localRow: row, seenEditedAt: null });
  const deps = (status: number | 'throw', body = '{"error":"Only planners and admins can change the draft."}') => ({
    fetch: jest.fn(async () => {
      if (status === 'throw') throw new Error('offline');
      return { status, text: async () => body };
    }),
    apiUrl: (p: string) => `https://example.test/api${p}`,
    headers: { Authorization: 'Bearer t' },
  });

  it('is done on 2xx', async () => {
    const d = deps(200);
    await expect(sendDraftRequest('PUT case_list_drafts/1', plan, d)).resolves.toBe('done');
    expect(d.fetch).toHaveBeenCalledWith('https://example.test/api/my-cases/drafts', expect.objectContaining({ method: 'PUT' }));
  });

  it('retries without a connection, on 401 and on 5xx (the draft stays queued)', async () => {
    for (const s of ['throw', 401, 503] as const) {
      await expect(sendDraftRequest('x', plan, deps(s))).rejects.toBeInstanceOf(UploadRetryError);
    }
  });

  it('drops a refused draft with the server sentence', async () => {
    await expect(sendDraftRequest('x', plan, deps(403))).rejects.toMatchObject({
      constructor: UploadRefusedError,
      serverMessage: 'Only planners and admins can change the draft.',
    });
  });
});
