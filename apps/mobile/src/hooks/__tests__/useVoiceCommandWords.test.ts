// useVoiceCommandWords and its store (services/voiceCommandWordsStore.ts): kept per signed-in
// person in the key-value store, cleaned on read, shared by every screen that shows them.
import { act, renderHook } from '@testing-library/react-native';

jest.mock('../../utils/mmkv', () => {
  const memory = new Map<string, string>();
  return {
    __memory: memory,
    storage: {
      getString: (key: string) => memory.get(key),
      set: (key: string, value: string) => memory.set(key, String(value)),
      remove: (key: string) => memory.delete(key),
    },
  };
});
const mockAuth: { user: { id: string | number } | null } = { user: { id: 'user-a' } };
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => mockAuth }));

import { useVoiceCommandWords } from '../useVoiceCommandWords';
import {
  VOICE_COMMAND_WORDS_KEY,
  readCommandWords,
  resetCommandWordsCacheForTests,
  writeCommandWords,
} from '../../services/voiceCommandWordsStore';
import { DEFAULT_COMMAND_WORDS, findCommandAtEnd } from '../../utils/voiceCommandWords';

const memory = jest.requireMock('../../utils/mmkv').__memory as Map<string, string>;

beforeEach(() => {
  memory.clear();
  resetCommandWordsCacheForTests();
  mockAuth.user = { id: 'user-a' };
});

describe('voiceCommandWordsStore', () => {
  it('keeps words per person under its own key, as JSON', () => {
    writeCommandWords('user-a', { next: ['weiter'] });
    expect(JSON.parse(memory.get(`${VOICE_COMMAND_WORDS_KEY}:user-a`)!)).toEqual({ next: ['weiter'] });
    expect(readCommandWords('user-a')).toEqual({ next: ['weiter'] });
    expect(readCommandWords('user-b')).toEqual({});
  });

  it('an empty choice removes the entry', () => {
    writeCommandWords('user-a', { next: ['weiter'] });
    writeCommandWords('user-a', {});
    expect(memory.has(`${VOICE_COMMAND_WORDS_KEY}:user-a`)).toBe(false);
  });

  it('cleans what it reads and survives damaged data', () => {
    memory.set(`${VOICE_COMMAND_WORDS_KEY}:user-a`, JSON.stringify({ next: [' Weiter. ', 'weiter'], bogus: ['x'] }));
    expect(readCommandWords('user-a')).toEqual({ next: ['weiter'] });
    resetCommandWordsCacheForTests();
    memory.set(`${VOICE_COMMAND_WORDS_KEY}:user-a`, '{not json');
    expect(readCommandWords('user-a')).toEqual({});
  });

  it('nobody signed in: nothing is read or written', () => {
    writeCommandWords(null, { next: ['weiter'] });
    expect(memory.size).toBe(0);
    expect(readCommandWords(undefined)).toEqual({});
  });
});

describe('useVoiceCommandWords', () => {
  it('gives the suggested words at first, with patterns that find them', () => {
    const { result } = renderHook(() => useVoiceCommandWords());
    expect(result.current.words.next).toEqual(DEFAULT_COMMAND_WORDS.next);
    expect(result.current.usesDefaults('next')).toBe(true);
    expect(findCommandAtEnd('closed in layers done', result.current.regexes)?.command).toBe('next');
  });

  it('adds, removes and restores, and every user of the hook sees the change', () => {
    const a = renderHook(() => useVoiceCommandWords());
    const b = renderHook(() => useVoiceCommandWords());
    act(() => {
      expect(a.result.current.addWord('next', 'Weiter').ok).toBe(true);
    });
    expect(b.result.current.words.next).toContain('weiter');
    expect(findCommandAtEnd('Knie links weiter', b.result.current.regexes)?.command).toBe('next');
    expect(b.result.current.usesDefaults('next')).toBe(false);

    act(() => {
      expect(a.result.current.removeWord('next', 'done').ok).toBe(true);
    });
    expect(b.result.current.words.next).not.toContain('done');

    act(() => a.result.current.restoreDefaults('next'));
    expect(b.result.current.words.next).toEqual(DEFAULT_COMMAND_WORDS.next);
  });

  it('a refused edit changes nothing', () => {
    const { result } = renderHook(() => useVoiceCommandWords());
    let outcome: ReturnType<typeof result.current.addWord> | undefined;
    act(() => {
      outcome = result.current.addWord('next', 'stop');
    });
    expect(outcome).toEqual({ ok: false, reason: 'otherCommand', other: 'stop' });
    expect(memory.size).toBe(0);
  });

  it('adds a language’s starting words once', () => {
    const { result } = renderHook(() => useVoiceCommandWords());
    let added = 0;
    act(() => {
      added = result.current.addLanguageWords('es');
    });
    expect(added).toBeGreaterThan(5);
    expect(result.current.words.back).toContain('atrás');
    act(() => {
      added = result.current.addLanguageWords('es');
    });
    expect(added).toBe(0);
  });

  it('follows the signed-in person', () => {
    const { result, rerender } = renderHook(() => useVoiceCommandWords());
    act(() => {
      result.current.addWord('next', 'weiter');
    });
    mockAuth.user = { id: 7 };
    rerender({});
    expect(result.current.words.next).toEqual(DEFAULT_COMMAND_WORDS.next);
    mockAuth.user = { id: 'user-a' };
    rerender({});
    expect(result.current.words.next).toContain('weiter');
  });

  it('restore all gives every command its suggested words', () => {
    const { result } = renderHook(() => useVoiceCommandWords());
    act(() => {
      result.current.addWord('next', 'weiter');
      result.current.addWord('save', 'speichern');
    });
    act(() => result.current.restoreDefaults());
    expect(result.current.words.next).toEqual(DEFAULT_COMMAND_WORDS.next);
    expect(result.current.words.save).toEqual(DEFAULT_COMMAND_WORDS.save);
    expect(memory.size).toBe(0);
  });
});
