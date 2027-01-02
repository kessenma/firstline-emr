// The "back" voice command and the person's own words in the two dictation hooks, with the
// speech engine and the voice prompts replaced by stand-ins (speech can't run in tests).
// Held here:
// - Guided: "back" keeps what was said before it in the field and moves to the field before,
//   listening there; on the first field it stays; own words (added in settings) drive it;
// - Hands-Free: "next" moves on, "back" returns to the field before and listens there; what
//   that field held is kept and new speech is added to it; stop words are not Hands-Free's.
import { act, renderHook, waitFor } from '@testing-library/react-native';

// Each test lets the last voice prompt and listening start finish (they start a duration
// timer), then unmounts its hook, which stops the timer.
const mounted: (() => void)[] = [];
afterEach(async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
  });
  while (mounted.length) mounted.pop()!();
});

jest.mock('../../../../../utils/mmkv', () => {
  const memory = new Map<string, string>();
  return {
    storage: {
      getString: (key: string) => memory.get(key),
      set: (key: string, value: string) => memory.set(key, String(value)),
      remove: (key: string) => memory.delete(key),
    },
  };
});
jest.mock('../../../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-a' } }) }));

const mockStt = {
  isReady: true,
  isListening: false,
  partialResult: '',
  audioLevel: 0,
  error: null as string | null,
  startListening: jest.fn(async () => {
    mockStt.isListening = true;
    mockStt.partialResult = '';
  }),
  stopListening: jest.fn(async () => {
    mockStt.isListening = false;
    return '';
  }),
  cancelListening: jest.fn(() => {
    mockStt.isListening = false;
  }),
};
jest.mock('../useSpeechToTextEngine', () => ({ useSpeechToTextEngine: () => ({ ...mockStt }) }));
const mockSpoken: string[] = [];
jest.mock('../../../../../hooks/useDictationTTS', () => ({
  useDictationTTS: () => ({
    speak: async (text: string) => {
      mockSpoken.push(text);
    },
    stop: () => {},
    isSpeaking: false,
    isKokoroReady: false,
  }),
}));

import { useFieldDictation } from '../useFieldDictation';
import { useHandsFreeDictation } from '../useHandsFreeDictation';
import { writeCommandWords, resetCommandWordsCacheForTests } from '../../../../../services/voiceCommandWordsStore';

beforeEach(() => {
  mockStt.isListening = false;
  mockStt.partialResult = '';
  mockStt.startListening.mockClear();
  mockStt.stopListening.mockClear();
  mockSpoken.length = 0;
  resetCommandWordsCacheForTests();
  writeCommandWords('user-a', {});
});

/** The engine hears `text` (a partial result) and the hook draws again. */
function hear(rerender: (props: object) => void, text: string) {
  mockStt.partialResult = text;
  rerender({});
}

describe('Guided (useFieldDictation): back', () => {
  it('keeps the text before "back" and moves to the field before, listening there', async () => {
    const { result, rerender, unmount } = renderHook(() => useFieldDictation());
    mounted.push(unmount);
    await act(async () => {
      result.current.goToField(1);
    });
    await act(async () => {
      await result.current.toggleRecording();
    });
    expect(result.current.currentFieldIndex).toBe(1);

    await act(async () => hear(rerender, 'Osteoarthritis of the left knee go back'));
    await waitFor(() => expect(result.current.currentFieldIndex).toBe(0));
    expect(result.current.fieldValues.diagnosis).toBe('Osteoarthritis of the left knee');
    expect(result.current.detectedTriggerWords.diagnosis).toBe('go back');
    expect(mockStt.startListening).toHaveBeenCalledTimes(2);
  });

  it('on the first field "back" stays there and keeps the text', async () => {
    const { result, rerender, unmount } = renderHook(() => useFieldDictation());
    mounted.push(unmount);
    await act(async () => {
      await result.current.toggleRecording();
    });
    await act(async () => hear(rerender, 'Total knee replacement go back'));
    await waitFor(() => expect(mockStt.startListening).toHaveBeenCalledTimes(2));
    expect(result.current.currentFieldIndex).toBe(0);
    expect(result.current.fieldValues.procedureName).toBe('Total knee replacement');
  });

  it('own words drive the commands, and a removed word no longer does', async () => {
    writeCommandWords('user-a', { back: ['zurück'], next: ['weiter'] });
    const { result, rerender, unmount } = renderHook(() => useFieldDictation());
    mounted.push(unmount);
    await act(async () => {
      await result.current.toggleRecording();
    });
    // "next" was replaced by "weiter": it stays in the text, nothing happens.
    await act(async () => hear(rerender, 'Hüfte rechts next'));
    expect(result.current.currentFieldIndex).toBe(0);
    await act(async () => hear(rerender, 'Hüfte rechts weiter'));
    await waitFor(() => expect(result.current.currentFieldIndex).toBe(1));
    expect(result.current.fieldValues.procedureName).toBe('Hüfte rechts');
    await act(async () => hear(rerender, 'Arthrose zurück'));
    await waitFor(() => expect(result.current.currentFieldIndex).toBe(0));
    expect(result.current.fieldValues.diagnosis).toBe('Arthrose');
  });
});

describe('Hands-Free (useHandsFreeDictation): next and back', () => {
  it('"next" moves on; "back" returns to the field before, keeps its text and listens there', async () => {
    const { result, rerender, unmount } = renderHook(() => useHandsFreeDictation());
    mounted.push(unmount);
    await act(async () => {
      await result.current.start();
    });
    await waitFor(() => expect(result.current.state).toBe('listening'));

    await act(async () => hear(rerender, 'Left carpal tunnel release next'));
    await waitFor(() => expect(result.current.currentFieldIndex).toBe(1));
    await waitFor(() => expect(result.current.state).toBe('listening'));
    expect(result.current.fieldValues.procedureName).toBe('Left carpal tunnel release');

    await act(async () => hear(rerender, 'Median nerve go back'));
    await waitFor(() => expect(result.current.currentFieldIndex).toBe(0));
    await waitFor(() => expect(result.current.state).toBe('listening'));
    expect(result.current.fieldValues.diagnosis).toBe('Median nerve');
    expect(result.current.fieldValues.procedureName).toBe('Left carpal tunnel release');
    expect(mockSpoken).toContain('Back to Procedure Name.');

    // New speech on the field is added to what it held.
    await act(async () => hear(rerender, 'with endoscope next'));
    await waitFor(() => expect(result.current.currentFieldIndex).toBe(1));
    expect(result.current.fieldValues.procedureName).toBe('Left carpal tunnel release with endoscope');
    await waitFor(() => expect(result.current.state).toBe('listening'));
  });

  it('stop words are not listened for in Hands-Free', async () => {
    const { result, rerender, unmount } = renderHook(() => useHandsFreeDictation());
    mounted.push(unmount);
    await act(async () => {
      await result.current.start();
    });
    await waitFor(() => expect(result.current.state).toBe('listening'));
    await act(async () => hear(rerender, 'bleeding did stop'));
    expect(result.current.currentFieldIndex).toBe(0);
    expect(result.current.state).toBe('listening');
    expect(mockStt.stopListening).not.toHaveBeenCalled();
  });
});
