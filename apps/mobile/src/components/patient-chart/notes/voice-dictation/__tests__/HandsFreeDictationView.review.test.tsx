// Hands-Free's review and Cancel on the chart (speech can't run on a simulator): rendered with a
// mocked useHandsFreeDictation.
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

const mockHf: Record<string, any> = {};

// The real module's constants are kept; its native parts are stubbed.
const mockNoStoredWords = {};
jest.mock('../../../../../hooks/useDictationTTS', () => ({ useDictationTTS: () => ({}) }));
jest.mock('../useSpeechToTextEngine', () => ({ useSpeechToTextEngine: () => ({}) }));
// Voice command words read the signed-in user (AuthContext pulls in native modules).
jest.mock('../../../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-a' } }) }));
jest.mock('../../../../../services/voiceCommandWordsStore', () => ({
  // One object: useSyncExternalStore needs the same snapshot each read.
  readCommandWords: () => mockNoStoredWords,
  writeCommandWords: jest.fn(),
  subscribeCommandWords: () => () => undefined,
}));
jest.mock('../useHandsFreeDictation', () => {
  const actual = jest.requireActual('../useHandsFreeDictation');
  return { ...actual, useHandsFreeDictation: jest.fn(() => mockHf) };
});
jest.mock('react-native-executorch', () => ({
  useLLM: () => ({ generate: jest.fn(), isReady: false }),
}));
jest.mock('../../../../../hooks/useVoiceDictationModels', () => ({
  isVoiceLLMModelDownloaded: () => false,
}));
jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('lucide-react-native', () =>
  new Proxy({}, { get: () => () => null }),
);

import { HandsFreeDictationView } from '../HandsFreeDictationView';
import { useHandsFreeDictation } from '../useHandsFreeDictation';

function hfState(over: Record<string, any>) {
  const fieldValues = { procedureName: 'ORIF', diagnosis: 'Fracture', notes: '', plan: '', ...over.fieldValues };
  Object.assign(mockHf, {
    state: 'review',
    currentFieldIndex: 0,
    currentField: 'procedureName',
    completedFields: new Set(),
    liveTranscript: '',
    detectedTriggerWords: { procedureName: null, diagnosis: null, notes: null, plan: null },
    dismissTriggerWord: jest.fn(),
    duration: 0,
    audioLevel: 0,
    isSTTReady: true,
    isTTSSpeaking: false,
    error: null,
    start: jest.fn(),
    cancel: jest.fn(),
    reset: jest.fn(),
    setFieldValue: jest.fn(),
    getResult: () =>
      Object.fromEntries(Object.entries(fieldValues).filter(([, v]) => (v as string).trim())),
    ...over,
    fieldValues,
  });
}

describe('HandsFreeDictationView on the chart', () => {
  beforeEach(() => {
    for (const key of Object.keys(mockHf)) delete mockHf[key];
    (useHandsFreeDictation as jest.Mock).mockClear();
  });

  it('review says the note is kept as a draft, and Save draft passes the text', () => {
    hfState({});
    const onSaveDraft = jest.fn();
    const onFieldsReady = jest.fn();
    const { getByText, getByTestId } = render(
      <HandsFreeDictationView
        onFieldsReady={onFieldsReady}
        onSaveDraft={onSaveDraft}
        onPublish={jest.fn()}
        onDictationChange={jest.fn()}
      />,
    );
    expect(getByText(/kept as a draft while you dictate/)).toBeTruthy();
    fireEvent.press(getByTestId('handsfree-save-draft'));
    expect(onSaveDraft).toHaveBeenCalledWith({ procedureName: 'ORIF', diagnosis: 'Fracture' });
    expect(mockHf.reset).toHaveBeenCalled();

    fireEvent.press(getByTestId('handsfree-open-form'));
    expect(onFieldsReady).toHaveBeenCalledWith({ procedureName: 'ORIF', diagnosis: 'Fracture' });
    // The closing prompt says the note is a draft.
    expect(useHandsFreeDictation).toHaveBeenCalledWith(expect.objectContaining({ keptAsDraft: true }));
  });

  it('without the draft autosave (settings try-out) nothing claims a draft', () => {
    hfState({});
    const { queryByText } = render(
      <HandsFreeDictationView onFieldsReady={jest.fn()} onSaveDraft={jest.fn()} />,
    );
    expect(queryByText(/kept as a draft/)).toBeNull();
    expect(useHandsFreeDictation).toHaveBeenCalledWith(expect.objectContaining({ keptAsDraft: false }));
  });

  it('Cancel mid-dictation hands over the text so far, the live sentence included', () => {
    hfState({
      state: 'listening',
      currentField: 'notes',
      currentFieldIndex: 2,
      liveTranscript: 'plate and screws',
    });
    const onCancel = jest.fn();
    const { getByText } = render(
      <HandsFreeDictationView
        onFieldsReady={jest.fn()}
        onSaveDraft={jest.fn()}
        onDictationChange={jest.fn()}
        onCancel={onCancel}
      />,
    );
    fireEvent.press(getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledWith({
      procedureName: 'ORIF',
      diagnosis: 'Fracture',
      notes: 'plate and screws',
    });
    expect(mockHf.cancel).toHaveBeenCalled();
  });
});
