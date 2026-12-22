// The note form's visit (Q110): a new note is saved with today's open visit unless the clinician
// picks another (or No visit); an edited note keeps its own; updates write encounter_id only when
// it changes (the server keeps the link when the field isn't sent).
import { renderHook, act } from '@testing-library/react-native';
import type { EncounterRow } from '@firstline/shared/visits';

const mockCreateNote = jest.fn(async (_data: Record<string, unknown>) => 'note-1');
const mockUpdateNote = jest.fn(async (_id: string, _data: Record<string, unknown>) => undefined);

jest.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', firstName: 'Test', lastName: 'Person', email: 'doc@example.test' } }),
}));
jest.mock('../../../../hooks/useNotes', () => ({
  useNoteMutations: () => ({
    createNote: mockCreateNote,
    updateNote: mockUpdateNote,
    publishNote: jest.fn(),
    deleteNote: jest.fn(),
    loading: false,
    error: null,
  }),
}));
jest.mock('../../../../hooks/useCareTeamActions', () => ({ useCareTeam: () => ({ careTeam: [] }) }));

import { useNoteFormViewModel } from '../useNoteFormViewModel';

const PATIENT = '11111111-1111-4111-8111-111111111111';

function visit(id: string, over: Partial<EncounterRow> = {}): EncounterRow {
  const start = new Date();
  start.setHours(0, 1, 0, 0);
  return {
    id,
    patientId: PATIENT,
    class: 'AMB',
    status: 'in_progress',
    startAt: start.toISOString(),
    endAt: null,
    reasonText: null,
    missionId: null,
    videoCallSessionId: null,
    source: 'clinician',
    recordedById: null,
    recordedByName: null,
    note: null,
    createdAt: start.toISOString(),
    updatedAt: start.toISOString(),
    ...over,
  };
}

const lastCreate = () => mockCreateNote.mock.calls[mockCreateNote.mock.calls.length - 1][0];
const lastUpdate = () => mockUpdateNote.mock.calls[mockUpdateNote.mock.calls.length - 1][1];

describe('note form visit (Q110)', () => {
  beforeEach(() => {
    mockCreateNote.mockClear();
    mockUpdateNote.mockClear();
  });

  it("saves a new note with today's open visit, even one made offline", async () => {
    const encounters = [visit('today')];
    const { result } = renderHook(() => useNoteFormViewModel(PATIENT, { encounters }));
    expect(result.current.noteVisitId).toBe('today');
    await act(async () => {
      await result.current.saveDraft();
    });
    expect(lastCreate()).toMatchObject({ patientId: PATIENT, encounterId: 'today' });
  });

  it('saves No visit when the clinician picks it, and writes a change only once', async () => {
    const encounters = [visit('today')];
    const { result } = renderHook(() => useNoteFormViewModel(PATIENT, { encounters }));
    act(() => result.current.setNoteVisit(null));
    await act(async () => {
      await result.current.saveDraft();
    });
    expect(lastCreate()).toMatchObject({ encounterId: null });

    // The draft exists now: the next save without a change leaves the visit alone.
    await act(async () => {
      await result.current.saveDraft();
    });
    expect(lastUpdate()).not.toHaveProperty('encounterId');

    act(() => result.current.setNoteVisit('today'));
    await act(async () => {
      await result.current.saveDraft();
    });
    expect(lastUpdate()).toMatchObject({ encounterId: 'today' });
  });

  it("keeps an edited note's own visit instead of today's", async () => {
    const encounters = [visit('today')];
    const { result } = renderHook(() => useNoteFormViewModel(PATIENT, { encounters }));
    act(() =>
      result.current.populateNote({
        id: 'n-old',
        patientId: PATIENT,
        email: '',
        noteType: 'blank',
        date: '',
        authorName: null,
        authorId: null,
        attendingPhysicianId: null,
        attendingPhysicianName: null,
        content: { noteField: 'x' },
        draft: true,
        encounterId: null,
        createdAt: '',
        updatedAt: '',
      }),
    );
    expect(result.current.noteVisitId).toBeNull();
    await act(async () => {
      await result.current.saveDraft();
    });
    expect(mockUpdateNote).toHaveBeenCalledWith('n-old', expect.not.objectContaining({ encounterId: expect.anything() }));
  });

  it('never writes a visit for callers without the picker', async () => {
    const { result } = renderHook(() => useNoteFormViewModel(PATIENT));
    await act(async () => {
      await result.current.saveDraft();
    });
    expect(lastCreate()).not.toHaveProperty('encounterId');
  });
});
