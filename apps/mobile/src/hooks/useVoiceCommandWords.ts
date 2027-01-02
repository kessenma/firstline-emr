// apps/mobile/src/hooks/useVoiceCommandWords.ts
// The signed-in person's voice command words for dictation (Guided, Hands-Free, the help and
// the hints) and the settings screen's edits. Storage: services/voiceCommandWordsStore.ts;
// the rules: utils/voiceCommandWords.ts.
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  readCommandWords,
  subscribeCommandWords,
  writeCommandWords,
} from '../services/voiceCommandWordsStore';
import {
  addCommandWord,
  addStartingWords,
  buildCommandRegexes,
  effectiveCommandWords,
  removeCommandWord,
  restoreDefaultWords,
  usesDefaults,
  type CommandRegexes,
  type CommandWordLists,
  type EditResult,
  type StartingLanguage,
  type StoredCommandWords,
  type VoiceCommand,
} from '../utils/voiceCommandWords';

export interface UseVoiceCommandWordsReturn {
  /** Every command's words in use now. */
  words: CommandWordLists;
  /** Patterns for detection (findCommandAtEnd). */
  regexes: CommandRegexes;
  /** True while a command has the suggested words as they are. */
  usesDefaults: (command: VoiceCommand) => boolean;
  addWord: (command: VoiceCommand, word: string) => EditResult;
  removeWord: (command: VoiceCommand, word: string) => EditResult;
  /** The suggested words again, for one command or (no argument) for all. */
  restoreDefaults: (command?: VoiceCommand) => void;
  /** Adds a language's starting words; returns how many were added. */
  addLanguageWords: (lang: StartingLanguage) => number;
}

export function useVoiceCommandWords(): UseVoiceCommandWordsReturn {
  const { user } = useAuth();
  const userId = user?.id != null ? String(user.id) : null;

  const getSnapshot = useCallback((): StoredCommandWords => readCommandWords(userId), [userId]);
  const stored = useSyncExternalStore(subscribeCommandWords, getSnapshot, getSnapshot);

  const words = useMemo(() => effectiveCommandWords(stored), [stored]);
  const regexes = useMemo(() => buildCommandRegexes(words), [words]);

  const addWord = useCallback((command: VoiceCommand, word: string) => {
    const result = addCommandWord(readCommandWords(userId), command, word);
    if (result.ok) writeCommandWords(userId, result.stored);
    return result;
  }, [userId]);

  const removeWord = useCallback((command: VoiceCommand, word: string) => {
    const result = removeCommandWord(readCommandWords(userId), command, word);
    if (result.ok) writeCommandWords(userId, result.stored);
    return result;
  }, [userId]);

  const restoreDefaults = useCallback((command?: VoiceCommand) => {
    writeCommandWords(userId, restoreDefaultWords(readCommandWords(userId), command));
  }, [userId]);

  const addLanguageWords = useCallback((lang: StartingLanguage) => {
    const { stored: next, added } = addStartingWords(readCommandWords(userId), lang);
    if (added > 0) writeCommandWords(userId, next);
    return added;
  }, [userId]);

  const isDefault = useCallback((command: VoiceCommand) => usesDefaults(stored, command), [stored]);

  return { words, regexes, usesDefaults: isDefault, addWord, removeWord, restoreDefaults, addLanguageWords };
}
