// Continuing a draft: the card's Continue asks Dictate or Type, and Hands-Free on a draft starts
// at the first empty field, skips filled ones and appends to the text already there.
import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, renderHook, act } from '@testing-library/react-native';

const mockNoStoredWords = {};
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
// Voice command words read the signed-in user (AuthContext pulls in native modules).
jest.mock('../../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-a' } }) }));
jest.mock('../../../../services/voiceCommandWordsStore', () => ({
  // One object: useSyncExternalStore needs the same snapshot each read.
  readCommandWords: () => mockNoStoredWords,
  writeCommandWords: jest.fn(),
  subscribeCommandWords: () => () => undefined,
}));
jest.mock('../EditHistoryAccordion', () => ({ EditHistoryAccordion: () => null }));
jest.mock('../../video-call/components/TranscriptView', () => ({ TranscriptView: () => null }));
jest.mock('../../../../config/featureFlags', () => ({ FeatureFlags: { VOICE_DICTATION: true } }));

const mockSpeak = jest.fn(async (_text: string) => undefined);
jest.mock('../../../../hooks/useDictationTTS', () => ({
  useDictationTTS: () => ({ speak: mockSpeak, stop: jest.fn(), isSpeaking: false }),
}));
let mockSessionEnded: ((reason: string, text: string) => void) | null = null;
jest.mock('../voice-dictation/useSpeechToTextEngine', () => ({
  useSpeechToTextEngine: (opts: { onSessionEnded: (r: string, t: string) => void }) => {
    mockSessionEnded = opts.onSessionEnded;
    return {
      startListening: jest.fn(async () => undefined),
      stopListening: jest.fn(async () => ''),
      cancelListening: jest.fn(),
      partialResult: '',
      audioLevel: 0,
      isReady: true,
      isListening: false,
      error: null,
    };
  },
}));

import { DraftedNoteCard } from '../DraftedNoteCard';
import { useHandsFreeDictation } from '../voice-dictation/useHandsFreeDictation';
import type { Note } from '../../../../types/notes';

function draft(over: Partial<Note> = {}): Note {
  return {
    id: 'd1',
    patientId: 'p1',
    email: 'doc@example.test',
    noteType: 'procedure',
    date: '2026-12-01T10:00:00.000Z',
    authorName: 'Test Person',
    authorId: 'u1',
    attendingPhysicianId: null,
    attendingPhysicianName: null,
    content: { procedureName: 'ORIF', diagnosis: '', notes: '', plan: '' } as any,
    draft: true,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...over,
  };
}

type AlertButton = { text: string; onPress?: () => void };

function renderCard(note: Note, onVoiceDictate?: (n: Note) => void) {
  const onEdit = jest.fn();
  const utils = render(
    <DraftedNoteCard
      note={note}
      isExpanded={false}
      isHighlighted={false}
      onToggleExpand={jest.fn()}
      onEdit={onEdit}
      onEditField={jest.fn()}
      onPublish={jest.fn()}
      onDelete={jest.fn()}
      onVoiceDictate={onVoiceDictate}
    />,
  );
  return { ...utils, onEdit };
}

describe('Continue on a draft card', () => {
  let alertSpy: jest.SpyInstance;
  beforeEach(() => {
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  const buttons = () => alertSpy.mock.calls[0][2] as AlertButton[];

  it('asks Dictate or Type; Type opens the note form, Dictate the dictation', () => {
    const onVoiceDictate = jest.fn();
    const note = draft();
    const { getByText, queryByText, onEdit } = renderCard(note, onVoiceDictate);
    // One main action: no separate Edit or Dictate chips any more.
    expect(queryByText('Edit')).toBeNull();
    expect(queryByText('Dictate')).toBeNull();

    fireEvent.press(getByText('Continue'));
    expect(alertSpy.mock.calls[0][0]).toBe('Continue this draft');
    expect(buttons().map(b => b.text)).toEqual(['Cancel', 'Type', 'Dictate']);

    buttons()[1].onPress?.();
    expect(onEdit).toHaveBeenCalledWith(note);
    buttons()[2].onPress?.();
    expect(onVoiceDictate).toHaveBeenCalledWith(note);
  });

  it('goes straight to typing when the draft cannot be dictated', () => {
    // A SOAP note: dictation only fills the procedure note's fields.
    const soap = draft({ noteType: 'subjective' });
    const a = renderCard(soap, jest.fn());
    fireEvent.press(a.getByText('Continue'));
    expect(alertSpy).not.toHaveBeenCalled();
    expect(a.onEdit).toHaveBeenCalledWith(soap);
    a.unmount();

    const b = renderCard(draft(), undefined);
    fireEvent.press(b.getByText('Continue'));
    expect(alertSpy).not.toHaveBeenCalled();
    expect(b.onEdit).toHaveBeenCalled();
  });
});

describe('Hands-Free on a draft', () => {
  beforeEach(() => {
    mockSpeak.mockClear();
    mockSessionEnded = null;
  });

  async function settle() {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  }

  it('starts at the first empty field, skips filled ones, appends, and speaks no prompt for them', async () => {
    jest.useFakeTimers();
    const initialValues = { procedureName: 'ORIF', notes: 'Plate' };
    const { result } = renderHook(() => useHandsFreeDictation({ initialValues }));
    await act(async () => {
      void result.current.start();
      await settle();
      jest.advanceTimersByTime(300);
      await settle();
    });
    expect(result.current.currentField).toBe('diagnosis');
    expect(result.current.fieldValues).toMatchObject({ procedureName: 'ORIF', notes: 'Plate' });
    expect([...result.current.completedFields].sort()).toEqual(['notes', 'procedureName']);
    expect(mockSpeak).toHaveBeenCalledWith('Now describe the diagnosis.');
    expect(mockSpeak).not.toHaveBeenCalledWith('Describe the procedure name.');

    // Silence ends the diagnosis: the next field asked for is the plan (notes is filled).
    await act(async () => {
      mockSessionEnded?.('silence', 'Distal radius fracture');
      await settle();
      jest.advanceTimersByTime(300);
      await settle();
    });
    expect(result.current.fieldValues.diagnosis).toBe('Distal radius fracture');
    expect(result.current.currentField).toBe('plan');
    expect(mockSpeak).not.toHaveBeenCalledWith('Describe the procedure details and any findings.');
    jest.useRealTimers();
  });

  it('walks every field, appending, when the draft is already full', async () => {
    jest.useFakeTimers();
    const full = { procedureName: 'A', diagnosis: 'B', notes: 'C', plan: 'D' };
    const { result } = renderHook(() => useHandsFreeDictation({ initialValues: full }));
    await act(async () => {
      void result.current.start();
      await settle();
      jest.advanceTimersByTime(300);
      await settle();
    });
    expect(result.current.currentField).toBe('procedureName');
    await act(async () => {
      mockSessionEnded?.('silence', 'more');
      await settle();
    });
    expect(result.current.fieldValues.procedureName).toBe('A more');
    jest.useRealTimers();
  });
});
