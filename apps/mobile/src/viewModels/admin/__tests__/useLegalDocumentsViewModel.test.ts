// useLegalDocumentsViewModel (admin parity M6d): the list, and one document's editor as the
// web's: the preview comes from the shared renderLegalDraft(), a save sends what was loaded so a
// newer save by someone else is caught, a publish saves unsaved typing first, and a translation
// check keeps what is being typed.
import { act, renderHook, waitFor } from '@testing-library/react-native';

jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'admin-token' } }));
jest.mock('../../../config', () => ({ getApiUrl: (p = '') => `https://clinic.example.test/api${p}` }));
jest.mock('../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));

import { useLegalDocumentEditorViewModel, useLegalDocumentsViewModel } from '../useLegalDocumentsViewModel';

const BASE = 'https://clinic.example.test/api';
const fetchMock = jest.fn();

function answer(status: number, body: unknown) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  });
}

const detail = (over: Record<string, unknown> = {}) => ({
  document: {
    kind: 'staff_terms',
    language: 'English',
    draftMarkdown: '# Staff terms\n\n## Who we are\n\n{{org.name}} runs this server.',
    draftCheckboxes: [],
    templateId: null,
    translationChecked: true,
    translationCheckedBy: null,
    translationCheckedAt: null,
    updatedAt: '2026-12-29T08:05:00.000Z',
    updatedBy: 'Amira',
    currentVersionId: null,
    versions: [],
    basePublished: false,
    ...over,
  },
  values: { 'org.name': 'Amman Surgical' },
});

const bodyOf = (i: number) => JSON.parse(fetchMock.mock.calls[i][1].body);

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('useLegalDocumentsViewModel', () => {
  it('loads the list, and says why when it can not', async () => {
    fetchMock.mockReturnValueOnce(answer(200, { documents: [{ kind: 'staff_terms', language: 'English' }] }));
    const { result } = renderHook(() => useLegalDocumentsViewModel());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.documents).toHaveLength(1);

    fetchMock.mockReturnValueOnce(answer(403, { message: 'Admins only.' }));
    await act(async () => result.current.reload());
    expect(result.current.error).toBe('Admins only.');
  });
});

describe('useLegalDocumentEditorViewModel', () => {
  async function opened(first = detail(), onChanged = jest.fn()) {
    fetchMock.mockReturnValueOnce(answer(200, first));
    const hook = renderHook(() => useLegalDocumentEditorViewModel('staff_terms', 'English', onChanged));
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    return { ...hook, onChanged };
  }

  it('previews the draft with the organization details filled in, as readers get it', async () => {
    const { result } = await opened();
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/admin/GET/legal-documents?kind=staff_terms&language=English`);
    expect(result.current.preview.content.title).toBe('Staff terms');
    expect(JSON.stringify(result.current.preview.content.sections)).toContain('Amman Surgical runs this server.');
    act(() => result.current.setMarkdown('# New title\n\n{{org.unknown}}'));
    expect(result.current.dirty).toBe(true);
    expect(result.current.preview.content.title).toBe('New title');
    expect(result.current.preview.unknown).toEqual(['org.unknown']);
  });

  it('saves with the time it was loaded, and shows a conflict when someone saved since', async () => {
    const { result, onChanged } = await opened();
    act(() => result.current.setMarkdown('# Changed'));
    fetchMock.mockReturnValueOnce(answer(409, { ok: false, conflict: { updatedBy: 'Omar', updatedAt: '2026-12-29T09:00:00.000Z' } }));
    await act(async () => result.current.save());
    expect(bodyOf(1)).toEqual({
      kind: 'staff_terms',
      language: 'English',
      action: 'save',
      markdown: '# Changed',
      checkboxes: [],
      expectedUpdatedAt: '2026-12-29T08:05:00.000Z',
      force: false,
    });
    expect(result.current.conflict).toEqual({ updatedBy: 'Omar', updatedAt: '2026-12-29T09:00:00.000Z' });
    expect(result.current.dirty).toBe(true);
    expect(onChanged).not.toHaveBeenCalled();

    // "Replace their changes" saves with force.
    fetchMock
      .mockReturnValueOnce(answer(200, { ok: true }))
      .mockReturnValueOnce(answer(200, detail({ draftMarkdown: '# Changed', updatedAt: '2026-12-29T09:01:00.000Z' })));
    await act(async () => result.current.save(true));
    expect(bodyOf(2).force).toBe(true);
    expect(result.current.conflict).toBeNull();
    expect(result.current.dirty).toBe(false);
    expect(result.current.notice?.kind).toBe('saved');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('saves unsaved typing before publishing, then publishes with the choices', async () => {
    const { result, onChanged } = await opened();
    act(() => result.current.setMarkdown('# Staff terms v2'));
    fetchMock
      .mockReturnValueOnce(answer(200, { ok: true }))
      .mockReturnValueOnce(answer(200, { ok: true, version: 1, versionId: 'v1' }))
      .mockReturnValueOnce(answer(200, detail({ draftMarkdown: '# Staff terms v2', currentVersionId: 'v1' })));
    let ok = false;
    await act(async () => {
      ok = await result.current.publish({ effectiveDate: '2027-01-05', requiresReacceptance: true, confirmUnchecked: false });
    });
    expect(ok).toBe(true);
    expect(bodyOf(1).action).toBe('save');
    expect(bodyOf(2)).toEqual({
      kind: 'staff_terms',
      language: 'English',
      action: 'publish',
      effectiveAt: '2027-01-05T00:00:00.000Z',
      requiresReacceptance: true,
      confirmUnchecked: false,
    });
    expect(result.current.notice).toEqual({ kind: 'saved', text: 'Published. Version 1 is now in use.' });
    expect(onChanged).toHaveBeenCalled();
  });

  it('shows the reasons of a refused publish and keeps the draft', async () => {
    const { result } = await opened();
    fetchMock.mockReturnValueOnce(
      answer(400, { message: 'This draft can’t be published yet.', problems: ['Fill in Address in the organization profile first.'] }),
    );
    let ok = true;
    await act(async () => {
      ok = await result.current.publish({ effectiveDate: '2027-01-05', requiresReacceptance: false, confirmUnchecked: false });
    });
    expect(ok).toBe(false);
    expect(bodyOf(1).action).toBe('publish');
    expect(result.current.problems).toEqual(['Fill in Address in the organization profile first.']);
    expect(result.current.notice?.kind).toBe('error');
  });

  it('marks a translation checked without losing what is being typed', async () => {
    fetchMock.mockReturnValueOnce(answer(200, detail({ language: 'Arabic', translationChecked: false })));
    const { result } = renderHook(() => useLegalDocumentEditorViewModel('patient_privacy', 'Arabic'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.setMarkdown('# مسودة'));
    fetchMock
      .mockReturnValueOnce(answer(200, { ok: true }))
      .mockReturnValueOnce(answer(200, detail({ language: 'Arabic', translationChecked: true })));
    await act(async () => result.current.setTranslationChecked(true));
    expect(bodyOf(1)).toEqual({ kind: 'patient_privacy', language: 'Arabic', action: 'check', checked: true });
    expect(result.current.detail?.translationChecked).toBe(true);
    expect(result.current.markdown).toBe('# مسودة');
    expect(result.current.dirty).toBe(true);
  });

  it('replaces the draft with the boilerplate and reads an old version', async () => {
    const { result } = await opened();
    fetchMock
      .mockReturnValueOnce(answer(200, { ok: true }))
      .mockReturnValueOnce(answer(200, detail({ draftMarkdown: '# Boilerplate' })));
    await act(async () => result.current.startFromBoilerplate());
    expect(bodyOf(1)).toEqual({ kind: 'staff_terms', language: 'English', action: 'boilerplate' });
    expect(result.current.markdown).toBe('# Boilerplate');

    fetchMock.mockReturnValueOnce(answer(200, { version: { version: 1, content: { title: 'T', sections: [] }, checkboxes: [] } }));
    let text: unknown = null;
    await act(async () => {
      text = await result.current.viewVersion('v1');
    });
    expect(fetchMock.mock.calls[3][0]).toBe(`${BASE}/admin/GET/legal-documents?versionId=v1`);
    expect(text).toMatchObject({ version: 1 });
  });
});
