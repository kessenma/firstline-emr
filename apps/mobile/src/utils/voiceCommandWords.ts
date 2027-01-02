// apps/mobile/src/utils/voiceCommandWords.ts
// The words that drive voice commands while dictating a note (Guided and Hands-Free), and the
// person's own choice of them. Pure: no storage and no React here (storage:
// services/voiceCommandWordsStore.ts; hook: hooks/useVoiceCommandWords.ts).
//
// Every command is editable (Kyle, voice-notes board Q2/Q3): each has suggested English words,
// the person may remove any of them, add their own and restore the suggested ones. A command
// keeps at least one word: removing the last one is refused, so no command is ever off.
// A word belongs to one command only. Detection looks at the end of the live text and matches
// whole words or phrases; user text is escaped before it goes into a pattern.

export const VOICE_COMMANDS = ['next', 'back', 'stop', 'redo', 'save'] as const;
export type VoiceCommand = (typeof VOICE_COMMANDS)[number];

/** The suggested words of each command (English). */
export const DEFAULT_COMMAND_WORDS: Readonly<Record<VoiceCommand, readonly string[]>> = {
  next: ['next', 'done', 'finished', 'continue', 'move on'],
  // Not plain "back": a field ending in "...lower back" would jump to the field before.
  back: ['go back', 'previous field'],
  stop: ['stop', 'cancel'],
  redo: ['redo', 'start over', 'restart'],
  save: ['save draft', 'save note'],
};

/**
 * Which command keeps a word that two lists hold (stored data from before a change, or a
 * restored suggestion that another command holds now), and which one wins two matches of the
 * same length. Save first, as Guided checked it first before words were editable.
 */
export const CLAIM_ORDER: readonly VoiceCommand[] = ['save', 'redo', 'stop', 'back', 'next'];

/** Longest word or phrase, in characters, after cleaning. */
export const MAX_COMMAND_WORD_LENGTH = 40;
/** Most words one command holds. */
export const MAX_WORDS_PER_COMMAND = 20;

/** The effective words of every command. */
export type CommandWordLists = Record<VoiceCommand, string[]>;

/**
 * What is kept for a person: a command's whole list once they changed it; a command that is
 * absent uses the suggested words.
 */
export type StoredCommandWords = Partial<Record<VoiceCommand, string[]>>;

// ── Cleaning ─────────────────────────────────────────────────────────────

/** Marks a recognizer or a person may put around or inside a word; dropped. */
const DROPPED_MARKS = /[.,!?;:"“”„«»¿¡…،؛؟。]/g;
/** Marks dropped only at the ends of a word (kept inside: o'clock, c++, x-ray). */
const EDGE_MARKS = /^[\s'’\-–—()[\]{}]+|[\s'’\-–—()[\]{}]+$/g;

function toNfc(text: string): string {
  try {
    return typeof text.normalize === 'function' ? text.normalize('NFC') : text;
  } catch {
    return text;
  }
}

/**
 * A word as it is kept and matched: NFC, lower case, marks dropped, spaces collapsed.
 * Null when nothing is left or it is longer than MAX_COMMAND_WORD_LENGTH.
 */
export function normalizeCommandWord(raw: unknown): string | null {
  const cleaned = cleanWord(raw);
  if (!cleaned || cleaned.length > MAX_COMMAND_WORD_LENGTH) return null;
  return cleaned;
}

function cleanWord(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return toNfc(raw)
    .toLowerCase()
    .replace(DROPPED_MARKS, ' ')
    .replace(/\s+/g, ' ')
    .replace(EDGE_MARKS, '')
    .trim();
}

/** Cleans, drops empty and repeated words, and keeps at most MAX_WORDS_PER_COMMAND. */
export function normalizeWordList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const raw of list) {
    const word = normalizeCommandWord(raw);
    if (word && !out.includes(word)) out.push(word);
    if (out.length >= MAX_WORDS_PER_COMMAND) break;
  }
  return out;
}

/**
 * Stored data as the app trusts it: known commands only, cleaned lists, a word in one command
 * only (CLAIM_ORDER decides), and an empty list dropped (the suggested words apply again).
 */
export function cleanStoredWords(raw: unknown): StoredCommandWords {
  const out: StoredCommandWords = {};
  if (!raw || typeof raw !== 'object') return out;
  const claimed = new Set<string>();
  for (const command of CLAIM_ORDER) {
    const value = (raw as Record<string, unknown>)[command];
    if (value === undefined) continue;
    const list = normalizeWordList(value).filter((w) => !claimed.has(w));
    if (list.length === 0) continue;
    list.forEach((w) => claimed.add(w));
    out[command] = list;
  }
  return out;
}

/**
 * Every command's words: the person's list where they changed it, else the suggested words.
 * The person's own lists claim their words first, so a suggested word they gave to another
 * command is not used twice. Editing keeps lists apart; only old or damaged data can leave a
 * command with no word (settings then shows it as off).
 */
export function effectiveCommandWords(stored: StoredCommandWords): CommandWordLists {
  const clean = cleanStoredWords(stored);
  const claimed = new Set<string>();
  Object.values(clean).forEach((list) => list?.forEach((w) => claimed.add(w)));
  const lists = {} as CommandWordLists;
  for (const command of CLAIM_ORDER) {
    const own = clean[command];
    if (own) {
      lists[command] = own;
      continue;
    }
    const list = DEFAULT_COMMAND_WORDS[command].filter((w) => !claimed.has(w));
    list.forEach((w) => claimed.add(w));
    lists[command] = list;
  }
  // Display order: the commands' own order.
  return VOICE_COMMANDS.reduce((acc, c) => ({ ...acc, [c]: lists[c] }), {} as CommandWordLists);
}

export function isDefaultWord(command: VoiceCommand, word: string): boolean {
  return DEFAULT_COMMAND_WORDS[command].includes(word);
}

/** True when a command's list is the suggested words as they are. */
export function usesDefaults(stored: StoredCommandWords, command: VoiceCommand): boolean {
  return cleanStoredWords(stored)[command] === undefined;
}

// ── Editing ──────────────────────────────────────────────────────────────

export type EditRefusal =
  | { ok: false; reason: 'empty' }
  | { ok: false; reason: 'tooLong' }
  | { ok: false; reason: 'duplicate' }
  | { ok: false; reason: 'full' }
  | { ok: false; reason: 'otherCommand'; other: VoiceCommand }
  | { ok: false; reason: 'last' }
  | { ok: false; reason: 'missing' };

export type EditResult = { ok: true; stored: StoredCommandWords; word: string } | EditRefusal;

/** Adds a word to a command. Refused when it is empty, too long, there, or another command's. */
export function addCommandWord(stored: StoredCommandWords, command: VoiceCommand, raw: string): EditResult {
  const word = cleanWord(raw);
  if (!word) return { ok: false, reason: 'empty' };
  if (word.length > MAX_COMMAND_WORD_LENGTH) return { ok: false, reason: 'tooLong' };
  const lists = effectiveCommandWords(stored);
  if (lists[command].includes(word)) return { ok: false, reason: 'duplicate' };
  const other = VOICE_COMMANDS.find((c) => c !== command && lists[c].includes(word));
  if (other) return { ok: false, reason: 'otherCommand', other };
  if (lists[command].length >= MAX_WORDS_PER_COMMAND) return { ok: false, reason: 'full' };
  return { ok: true, word, stored: { ...cleanStoredWords(stored), [command]: [...lists[command], word] } };
}

/** Removes a word (suggested or own). The last word of a command is kept: refused with 'last'. */
export function removeCommandWord(stored: StoredCommandWords, command: VoiceCommand, raw: string): EditResult {
  const word = normalizeCommandWord(raw);
  const lists = effectiveCommandWords(stored);
  if (!word || !lists[command].includes(word)) return { ok: false, reason: 'missing' };
  if (lists[command].length <= 1) return { ok: false, reason: 'last' };
  return {
    ok: true,
    word,
    stored: { ...cleanStoredWords(stored), [command]: lists[command].filter((w) => w !== word) },
  };
}

/**
 * The suggested words again: for one command, or for all when no command is given. A suggested
 * word another command holds now goes back to this one (a list left empty by that uses its
 * suggested words again).
 */
export function restoreDefaultWords(stored: StoredCommandWords, command?: VoiceCommand): StoredCommandWords {
  if (!command) return {};
  const defaults = DEFAULT_COMMAND_WORDS[command];
  const next: StoredCommandWords = {};
  for (const [other, list] of Object.entries(cleanStoredWords(stored)) as [VoiceCommand, string[]][]) {
    if (other === command) continue;
    const kept = list.filter((w) => !defaults.includes(w));
    if (kept.length > 0) next[other] = kept;
  }
  return next;
}

// ── Starting words in other languages ───────────────────────────────────

export type StartingLanguage = 'de' | 'es' | 'fr' | 'ar';

/** Plain, common words per language, offered in settings (the person can edit them after). */
export const STARTING_WORDS: Readonly<Record<StartingLanguage, Readonly<Record<VoiceCommand, readonly string[]>>>> = {
  de: {
    next: ['weiter', 'nächstes', 'fertig'],
    back: ['zurück'],
    stop: ['stopp', 'pause'],
    redo: ['nochmal', 'neu anfangen'],
    save: ['speichern', 'notiz speichern'],
  },
  es: {
    next: ['siguiente', 'listo', 'continuar'],
    back: ['atrás', 'volver'],
    stop: ['para', 'pausa'],
    redo: ['repetir', 'otra vez'],
    save: ['guardar', 'guardar nota'],
  },
  fr: {
    next: ['suivant', 'terminé', 'continuer'],
    back: ['retour', 'précédent'],
    stop: ['arrête', 'pause'],
    redo: ['recommencer', 'refaire'],
    save: ['enregistrer', 'enregistrer la note'],
  },
  ar: {
    next: ['التالي', 'تم', 'انتهيت'],
    back: ['رجوع', 'السابق'],
    stop: ['توقف', 'إيقاف'],
    redo: ['إعادة', 'من جديد'],
    save: ['احفظ', 'حفظ الملاحظة'],
  },
};

/** Each language's own name, as the offer shows it. */
export const STARTING_LANGUAGE_NAMES: Readonly<Record<StartingLanguage, string>> = {
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
  ar: 'العربية',
};

export const STARTING_LANGUAGES = Object.keys(STARTING_WORDS) as StartingLanguage[];

/** The starting set of a language tag ('de', 'de-AT'), or null when there is none. */
export function startingLanguageOf(tag: unknown): StartingLanguage | null {
  if (typeof tag !== 'string') return null;
  const base = tag.toLowerCase().split(/[-_]/)[0];
  return (STARTING_LANGUAGES as string[]).includes(base) ? (base as StartingLanguage) : null;
}

/**
 * Adds a language's starting words to every command. A word another command holds, or one
 * over a command's limit, is left out quietly. Returns the words that were added.
 */
export function addStartingWords(
  stored: StoredCommandWords,
  lang: StartingLanguage,
): { stored: StoredCommandWords; added: number } {
  let current = stored;
  let added = 0;
  for (const command of VOICE_COMMANDS) {
    for (const word of STARTING_WORDS[lang][command]) {
      const result = addCommandWord(current, command, word);
      if (result.ok) {
        current = result.stored;
        added += 1;
      }
    }
  }
  return { stored: cleanStoredWords(current), added };
}

// ── Detection ────────────────────────────────────────────────────────────

/** What may stand before a command: the start of the text, a space or a mark. */
const BEFORE = `(^|[\\s"'“”‘’«»„()\\[\\]{}\\-–—¿¡.,!?;:…،؛؟])`;
/** What may follow it at the end of the text: marks and spaces only. */
const AFTER = `([\\s.,!?;:…،؛؟。"'“”‘’»)]*)$`;

/** Escapes text for use inside a RegExp ("c++" is matched as written). */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
}

/**
 * A pattern that finds one of `words` at the end of a text, as a whole word or phrase, with
 * marks after it. Null for an empty list. Groups: 1 = what stands before, 2 = the word.
 */
export function buildCommandRegex(words: readonly string[]): RegExp | null {
  const alternatives = normalizeWordList(words)
    .sort((a, b) => b.length - a.length)
    .map((w) => w.split(' ').map(escapeRegExp).join('\\s+'));
  if (alternatives.length === 0) return null;
  return new RegExp(`${BEFORE}(${alternatives.join('|')})${AFTER}`, 'i');
}

export type CommandRegexes = Record<VoiceCommand, RegExp | null>;

export function buildCommandRegexes(lists: CommandWordLists): CommandRegexes {
  return VOICE_COMMANDS.reduce(
    (acc, command) => ({ ...acc, [command]: buildCommandRegex(lists[command]) }),
    {} as CommandRegexes,
  );
}

export interface CommandMatch {
  command: VoiceCommand;
  /** The command as it was heard (original case), without marks. */
  word: string;
  /** Where the command starts in the (NFC) text. */
  index: number;
  /** The text before the command, not trimmed. */
  before: string;
}

/**
 * The command the text ends with, among `only` (default: every command). When two match, the
 * longer one wins ("full stop" over "stop"); equal lengths go by CLAIM_ORDER.
 */
export function findCommandAtEnd(
  text: string,
  regexes: CommandRegexes,
  only: readonly VoiceCommand[] = VOICE_COMMANDS,
): CommandMatch | null {
  if (!text) return null;
  const subject = toNfc(text);
  let best: CommandMatch | null = null;
  for (const command of CLAIM_ORDER) {
    if (!only.includes(command)) continue;
    const regex = regexes[command];
    if (!regex) continue;
    const m = regex.exec(subject);
    if (!m) continue;
    const index = m.index + m[1].length;
    if (!best || index < best.index) {
      best = { command, word: m[2], index, before: subject.slice(0, index) };
    }
  }
  return best;
}

/** Words for showing: each in quotes, joined with spaces ("next" "done"). */
export function quotedWords(words: readonly string[], max = words.length): string {
  return words
    .slice(0, max)
    .map((w) => `"${w}"`)
    .join(' ');
}
