// The crash-safe dictation draft (useDictationDraftAutosave): ONE draft, created at the first
// text, updated every few seconds, on a field move and when the app goes to the background,
// without edit records until the final save.
import { renderHook, act } from '@testing-library/react-native';
import { AppState } from 'react-native';

const mockCreateNote = jest.fn(async (_data: Record<string, unknown>) => 'new-draft');
const mockUpdateNote = jest.fn(async (_id: string, _data: Record<string, unknown>) => undefined);
const mockDeleteNote = jest.fn(async (_id: string) => undefined);

jest.mock('../../../../../hooks/useNotes', () => ({
  useNoteMutations: () => ({
    createNote: mockCreateNote,
    updateNote: mockUpdateNote,
    publishNote: jest.fn(),
    deleteNote: mockDeleteNote,
    loading: false,
    error: null,
  }),
}));

import { useDictationDraftAutosave } from '../useDictationDraftAutosave';
import type { Note } from '../../../../../types/notes';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const AUTHOR = { id: 'u1', name: 'Test Person', email: 'doc@example.test' };
const visitForNewNote = jest.fn(async () => 'visit-today');

let appStateHandler: ((state: string) => void) | null = null;

function draft(over: Partial<Note> = {}): Note {
  return {
    id: 'old-draft',
    patientId: PATIENT,
    email: AUTHOR.email,
    noteType: 'procedure',
    date: '2026-12-01T10:00:00.000Z',
    authorName: AUTHOR.name,
    authorId: AUTHOR.id,
    attendingPhysicianId: null,
    attendingPhysicianName: null,
    content: {
      attendingPhysician: 'Test Person',
      procedureName: 'ORIF',
      diagnosis: 'Fracture',
      cptCodes: ['25607'],
      icd10Codes: [],
      notes: '',
      plan: '',
    } as any,
    draft: true,
    encounterId: 'visit-old',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...over,
  };
}

async function settle() {
  // Let queued writes (a promise chain) run.
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

function setup() {
  return renderHook(() =>
    useDictationDraftAutosave({ patientId: PATIENT, author: AUTHOR, visitForNewNote }),
  );
}

describe('useDictationDraftAutosave', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockCreateNote.mockClear();
    mockUpdateNote.mockClear();
    mockDeleteNote.mockClear();
    visitForNewNote.mockClear();
    appStateHandler = null;
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, handler: any) => {
      appStateHandler = handler;
      return { remove: jest.fn() };
    }) as any);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('creates ONE draft at the first text, with the visit, however fast the text comes', async () => {
    const { result } = setup();
    act(() => result.current.begin(null));
    // Nothing to keep yet.
    await act(async () => {
      result.current.report({}, 'procedureName');
      await settle();
    });
    expect(mockCreateNote).not.toHaveBeenCalled();

    await act(async () => {
      result.current.report({ procedureName: 'OR' }, 'procedureName');
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      result.current.report({ procedureName: 'ORIF left' }, 'procedureName');
      await settle();
    });
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
    expect(mockCreateNote.mock.calls[0][0]).toMatchObject({
      patientId: PATIENT,
      noteType: 'procedure',
      draft: true,
      encounterId: 'visit-today',
      authorId: 'u1',
      email: AUTHOR.email,
    });
    expect((mockCreateNote.mock.calls[0][0] as any).content).toMatchObject({
      attendingPhysician: 'Test Person',
      cptCodes: [],
      icd10Codes: [],
    });
  });

  it('updates the draft every few seconds while the text changes, without edit records', async () => {
    const { result } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
    });
    await act(async () => {
      result.current.report({ procedureName: 'ORIF left' }, 'procedureName');
      result.current.report({ procedureName: 'ORIF left wrist' }, 'procedureName');
      jest.advanceTimersByTime(2900);
      await settle();
    });
    expect(mockUpdateNote).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(200);
      await settle();
    });
    expect(mockUpdateNote).toHaveBeenCalledTimes(1);
    const [id, data] = mockUpdateNote.mock.calls[0];
    expect(id).toBe('new-draft');
    expect(data).toMatchObject({ skipEditRecord: true, editorId: 'u1' });
    expect((data as any).content.procedureName).toBe('ORIF left wrist');
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
  });

  it('saves at once when the speaker moves to the next field', async () => {
    const { result } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
      result.current.report({ procedureName: 'ORIF', diagnosis: 'Frac' }, 'diagnosis');
      await settle();
    });
    expect(mockUpdateNote).toHaveBeenCalledTimes(1);
    expect((mockUpdateNote.mock.calls[0][1] as any).content.diagnosis).toBe('Frac');
  });

  it('saves at once when the app goes to the background', async () => {
    const { result } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
      result.current.report({ procedureName: 'ORIF and the sentence being' }, 'procedureName');
      appStateHandler?.('background');
      await settle();
    });
    expect(mockUpdateNote).toHaveBeenCalledTimes(1);
    expect((mockUpdateNote.mock.calls[0][1] as any).content.procedureName).toBe(
      'ORIF and the sentence being',
    );
  });

  it('continues an existing draft: updates it, never creates, keeps its other content', async () => {
    const { result } = setup();
    const base = draft();
    act(() => result.current.begin(base));
    // The draft's own text, reported back, is nothing new.
    await act(async () => {
      result.current.report({ procedureName: 'ORIF', diagnosis: 'Fracture' }, 'notes');
      jest.advanceTimersByTime(3500);
      await settle();
    });
    expect(mockUpdateNote).not.toHaveBeenCalled();
    expect(result.current.hasUnsavedDictation()).toBe(false);

    await act(async () => {
      result.current.report({ procedureName: 'ORIF', diagnosis: 'Fracture', notes: 'Plate' }, 'notes');
      jest.advanceTimersByTime(3500);
      await settle();
    });
    expect(mockCreateNote).not.toHaveBeenCalled();
    expect(mockUpdateNote).toHaveBeenCalledTimes(1);
    const [id, data] = mockUpdateNote.mock.calls[0];
    expect(id).toBe('old-draft');
    expect((data as any).content).toMatchObject({
      procedureName: 'ORIF',
      notes: 'Plate',
      cptCodes: ['25607'],
      attendingPhysician: 'Test Person',
    });
    expect(result.current.hasUnsavedDictation()).toBe(true);
  });

  it('final Save draft updates the autosaved draft with one edit record; no second note', async () => {
    const { result } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
    });
    let id: string | null = null;
    await act(async () => {
      const session = result.current.stop();
      id = await result.current.finish(session, { procedureName: 'ORIF', plan: 'Cast' }, { publish: false });
    });
    expect(id).toBe('new-draft');
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
    const last = mockUpdateNote.mock.calls[mockUpdateNote.mock.calls.length - 1];
    expect(last[0]).toBe('new-draft');
    expect(last[1]).toMatchObject({ skipEditRecord: false, draft: true });
    const withRecord = mockUpdateNote.mock.calls.filter(c => (c[1] as any).skipEditRecord === false);
    expect(withRecord).toHaveLength(1);
  });

  it('Publish turns the autosaved draft into a published note (draft: false)', async () => {
    const { result } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
    });
    await act(async () => {
      await result.current.finish(result.current.stop(), { procedureName: 'ORIF' }, { publish: true });
    });
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
    const last = mockUpdateNote.mock.calls[mockUpdateNote.mock.calls.length - 1];
    expect(last[1]).toMatchObject({ draft: false, skipEditRecord: false });
  });

  it('a save with no autosave yet creates the note once', async () => {
    const { result } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      await result.current.finish(result.current.stop(), { notes: 'Typed' }, { publish: false });
    });
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
    expect(mockCreateNote.mock.calls[0][0]).toMatchObject({ draft: true });
  });

  it('a save that was interrupted mid-create still ends with one note', async () => {
    let resolveCreate: (id: string) => void = () => {};
    mockCreateNote.mockImplementationOnce(
      () => new Promise<string>(resolve => { resolveCreate = resolve; }),
    );
    const { result } = setup();
    act(() => result.current.begin(null));
    let saved: Promise<string | null> = Promise.resolve(null);
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
      saved = result.current.finish(result.current.stop(), { procedureName: 'ORIF' }, { publish: false });
      await settle();
      resolveCreate('slow-draft');
      await settle();
    });
    await expect(saved).resolves.toBe('slow-draft');
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
  });

  it('Discard deletes a draft the dictation created', async () => {
    const { result } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
    });
    await act(async () => {
      await result.current.discard(result.current.stop());
    });
    expect(mockDeleteNote).toHaveBeenCalledWith('new-draft');
  });

  it('Discard never deletes a draft that existed before: it puts its text back', async () => {
    const { result } = setup();
    const base = draft();
    act(() => result.current.begin(base));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF', diagnosis: 'Fracture', notes: 'Plate' }, 'notes');
      appStateHandler?.('background');
      await settle();
    });
    await act(async () => {
      await result.current.discard(result.current.stop());
    });
    expect(mockDeleteNote).not.toHaveBeenCalled();
    const last = mockUpdateNote.mock.calls[mockUpdateNote.mock.calls.length - 1];
    expect(last[0]).toBe('old-draft');
    expect(last[1]).toMatchObject({ content: base.content, skipEditRecord: true });
  });

  it('ignores reports once the session is stopped (a view clearing its fields)', async () => {
    const { result } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
      result.current.stop();
      result.current.report({}, 'procedureName');
      jest.advanceTimersByTime(5000);
      await settle();
    });
    const emptied = mockUpdateNote.mock.calls.filter(c => !(c[1] as any).content?.procedureName);
    expect(emptied).toHaveLength(0);
  });

  it('writes the latest text when the chart closes mid-dictation', async () => {
    const { result, unmount } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
      result.current.report({ procedureName: 'ORIF left' }, 'procedureName');
    });
    await act(async () => {
      unmount();
      await settle();
    });
    const last = mockUpdateNote.mock.calls[mockUpdateNote.mock.calls.length - 1];
    expect((last[1] as any).content.procedureName).toBe('ORIF left');
  });

  it('hands the draft to the note form as a Note with the dictated text', async () => {
    const { result } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
    });
    let note: Note | null = null;
    await act(async () => {
      note = await result.current.handOff(result.current.stop(), { procedureName: 'ORIF', plan: 'Cast' });
    });
    expect(note).toMatchObject({
      id: 'new-draft',
      draft: true,
      noteType: 'procedure',
      encounterId: 'visit-today',
      content: { procedureName: 'ORIF', plan: 'Cast' },
    });
    // Written without an edit record; the form's own close makes that one.
    const last = mockUpdateNote.mock.calls[mockUpdateNote.mock.calls.length - 1];
    expect(last[1]).toMatchObject({ skipEditRecord: true });
  });
});
