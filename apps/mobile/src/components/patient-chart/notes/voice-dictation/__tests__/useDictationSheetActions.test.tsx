// The dictation sheet's actions on the chart (useDictationSheetActions): Save draft, Publish,
// "Open in the note form", closing and Hands-Free Cancel all use the ONE autosaved draft.
import { renderHook, act } from '@testing-library/react-native';
import { Alert, AppState } from 'react-native';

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

import { useDictationSheetActions, type DictationFormStart } from '../useDictationSheetActions';
import type { Note } from '../../../../../types/notes';

const PATIENT = '11111111-1111-4111-8111-111111111111';
const AUTHOR = { id: 'u1', name: 'Test Person', email: 'doc@example.test' };

type AlertButton = { text: string; onPress?: () => void };

async function settle() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}

function existingDraft(): Note {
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
    content: { procedureName: 'ORIF', diagnosis: '', notes: '', plan: '', cptCodes: [] } as any,
    draft: true,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };
}

function setup() {
  const closeSheet = jest.fn();
  const showSaved = jest.fn();
  const formStarts: Promise<DictationFormStart>[] = [];
  const openForm = jest.fn((start: Promise<DictationFormStart>) => {
    formStarts.push(start);
  });
  const hook = renderHook(() =>
    useDictationSheetActions({
      patientId: PATIENT,
      author: AUTHOR,
      visitForNewNote: async () => null,
      closeSheet,
      showSaved,
      openForm,
    }),
  );
  return { ...hook, closeSheet, showSaved, openForm, formStarts };
}

describe('useDictationSheetActions', () => {
  let alertSpy: jest.SpyInstance;
  beforeEach(() => {
    jest.useFakeTimers();
    mockCreateNote.mockClear();
    mockUpdateNote.mockClear();
    mockDeleteNote.mockClear();
    mockCreateNote.mockImplementation(async () => 'new-draft');
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    jest.spyOn(AppState, 'addEventListener').mockImplementation((() => ({ remove: jest.fn() })) as any);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const lastButtons = (): AlertButton[] => {
    const call = alertSpy.mock.calls[alertSpy.mock.calls.length - 1];
    return call[2] as AlertButton[];
  };

  it('Save draft after autosave updates that draft and creates no second note', async () => {
    const { result, closeSheet, showSaved } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
    });
    expect(mockCreateNote).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.saveDraft({ procedureName: 'ORIF', diagnosis: 'Fracture' });
    });
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
    const last = mockUpdateNote.mock.calls[mockUpdateNote.mock.calls.length - 1];
    expect(last[0]).toBe('new-draft');
    expect(last[1]).toMatchObject({ draft: true, skipEditRecord: false });
    expect(closeSheet).toHaveBeenCalled();
    expect(showSaved).toHaveBeenCalledWith('new-draft', false);

    // The sheet then reports its close: nothing is asked, nothing else is written.
    const writes = mockUpdateNote.mock.calls.length;
    await act(async () => {
      result.current.sheetClosed();
      await settle();
    });
    expect(alertSpy).not.toHaveBeenCalled();
    expect(mockUpdateNote.mock.calls.length).toBe(writes);
  });

  it('Publish after autosave publishes that same draft', async () => {
    const { result, showSaved } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
      await result.current.publish({ procedureName: 'a', diagnosis: 'b', notes: 'c', plan: 'd' });
    });
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
    const last = mockUpdateNote.mock.calls[mockUpdateNote.mock.calls.length - 1];
    expect(last[1]).toMatchObject({ draft: false });
    expect(showSaved).toHaveBeenCalledWith('new-draft', true);
  });

  it('a failed save says so and opens the note form on the autosaved draft', async () => {
    const { result, openForm, formStarts } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
    });
    // stop() has nothing new to write; the final update fails.
    mockUpdateNote.mockImplementationOnce(async () => {
      throw new Error('disk full');
    });
    await act(async () => {
      await result.current.saveDraft({ procedureName: 'ORIF' });
      await settle();
    });
    expect(alertSpy).toHaveBeenCalledWith('Note not saved', expect.any(String));
    expect(openForm).toHaveBeenCalledTimes(1);
    const start = await formStarts[0];
    expect(start.note?.id).toBe('new-draft');
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
  });

  it('"Open in the note form" opens the form editing the autosaved draft', async () => {
    const { result, formStarts } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
      result.current.openInForm({ procedureName: 'ORIF', plan: 'Cast' });
      await settle();
    });
    const start = await formStarts[0];
    expect(start.note).toMatchObject({ id: 'new-draft', content: { plan: 'Cast' } });
    expect(start.fields).toBeNull();
    expect(mockCreateNote).toHaveBeenCalledTimes(1);
  });

  it('"Open in the note form" with nothing dictated opens an empty new note', async () => {
    const { result, formStarts } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.openInForm({});
      await settle();
    });
    await expect(formStarts[0]).resolves.toEqual({ note: null, fields: null });
    expect(mockCreateNote).not.toHaveBeenCalled();
  });

  it('closing with unsaved dictation asks once; Keep as draft keeps it with one edit record', async () => {
    const { result, showSaved } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
      // BottomSheet reports a close up to three times.
      result.current.sheetClosed();
      result.current.sheetClosed();
      result.current.sheetClosed();
      await settle();
    });
    expect(alertSpy).toHaveBeenCalledTimes(1);
    expect(alertSpy.mock.calls[0][0]).toBe('Keep this dictation?');
    const buttons = lastButtons().map(b => b.text);
    expect(buttons).toEqual(['Discard', 'Keep as draft']);

    await act(async () => {
      lastButtons()[1].onPress?.();
      await settle();
    });
    expect(mockDeleteNote).not.toHaveBeenCalled();
    const last = mockUpdateNote.mock.calls[mockUpdateNote.mock.calls.length - 1];
    expect(last[1]).toMatchObject({ skipEditRecord: false, draft: true });
    expect(showSaved).toHaveBeenCalledWith('new-draft', false);
  });

  it('closing and Discard deletes the draft the dictation created', async () => {
    const { result } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
      result.current.sheetClosed();
      await settle();
    });
    await act(async () => {
      lastButtons()[0].onPress?.();
      await settle();
    });
    expect(mockDeleteNote).toHaveBeenCalledWith('new-draft');
  });

  it('Discard on an existing draft never deletes it', async () => {
    const { result } = setup();
    act(() => result.current.begin(existingDraft()));
    expect(result.current.initialContent()).toEqual({ procedureName: 'ORIF' });
    await act(async () => {
      result.current.report({ procedureName: 'ORIF', diagnosis: 'New text' }, 'diagnosis');
      result.current.sheetClosed();
      await settle();
    });
    await act(async () => {
      lastButtons()[0].onPress?.();
      await settle();
    });
    expect(mockDeleteNote).not.toHaveBeenCalled();
    expect(mockCreateNote).not.toHaveBeenCalled();
    const last = mockUpdateNote.mock.calls[mockUpdateNote.mock.calls.length - 1];
    expect(last[0]).toBe('old-draft');
    expect((last[1] as any).content.diagnosis).toBe('');
  });

  it('closing without any dictation asks nothing', async () => {
    const { result } = setup();
    act(() => result.current.begin(existingDraft()));
    await act(async () => {
      result.current.sheetClosed();
      await settle();
    });
    expect(alertSpy).not.toHaveBeenCalled();
    expect(mockUpdateNote).not.toHaveBeenCalled();
  });

  it('Hands-Free Cancel: Keep closes the sheet with the text spoken so far', async () => {
    const { result, closeSheet } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
      result.current.handsFreeCancel({ procedureName: 'ORIF', diagnosis: 'half a sent' });
      // The view clears its fields right after: ignored.
      result.current.report({}, 'procedureName');
      await settle();
    });
    await act(async () => {
      lastButtons()[1].onPress?.();
      await settle();
    });
    expect(closeSheet).toHaveBeenCalled();
    const last = mockUpdateNote.mock.calls[mockUpdateNote.mock.calls.length - 1];
    expect((last[1] as any).content).toMatchObject({ procedureName: 'ORIF', diagnosis: 'half a sent' });
  });

  it('Hands-Free Cancel: Discard deletes the draft and the next dictation starts a new one', async () => {
    const { result } = setup();
    act(() => result.current.begin(null));
    await act(async () => {
      result.current.report({ procedureName: 'ORIF' }, 'procedureName');
      await settle();
      result.current.handsFreeCancel({ procedureName: 'ORIF' });
      await settle();
    });
    mockCreateNote.mockImplementation(async () => 'second-draft');
    await act(async () => {
      lastButtons()[0].onPress?.();
      await settle();
    });
    expect(mockDeleteNote).toHaveBeenCalledWith('new-draft');
    await act(async () => {
      result.current.report({ procedureName: 'Again' }, 'procedureName');
      await settle();
    });
    expect(mockCreateNote).toHaveBeenCalledTimes(2);
  });
});
