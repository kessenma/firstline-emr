// Voice command words (utils/voiceCommandWords.ts): cleaning, editing, starting words and
// detection at the end of the live text. Made-up dictation only.
import {
  CLAIM_ORDER,
  DEFAULT_COMMAND_WORDS,
  MAX_COMMAND_WORD_LENGTH,
  MAX_WORDS_PER_COMMAND,
  STARTING_LANGUAGES,
  STARTING_WORDS,
  VOICE_COMMANDS,
  addCommandWord,
  addStartingWords,
  buildCommandRegex,
  buildCommandRegexes,
  cleanStoredWords,
  effectiveCommandWords,
  escapeRegExp,
  findCommandAtEnd,
  isDefaultWord,
  normalizeCommandWord,
  normalizeWordList,
  quotedWords,
  removeCommandWord,
  restoreDefaultWords,
  startingLanguageOf,
  usesDefaults,
  type StoredCommandWords,
  type VoiceCommand,
} from '../voiceCommandWords';

const defaults = buildCommandRegexes(effectiveCommandWords({}));
const find = (text: string, stored: StoredCommandWords = {}, only?: readonly VoiceCommand[]) =>
  findCommandAtEnd(text, buildCommandRegexes(effectiveCommandWords(stored)), only);

describe('suggested words', () => {
  it('are the words dictation used before, plus back', () => {
    expect(DEFAULT_COMMAND_WORDS).toEqual({
      next: ['next', 'done', 'finished', 'continue', 'move on'],
      back: ['go back', 'previous field'],
      stop: ['stop', 'cancel'],
      redo: ['redo', 'start over', 'restart'],
      save: ['save draft', 'save note'],
    });
    expect([...CLAIM_ORDER].sort()).toEqual([...VOICE_COMMANDS].sort());
  });

  it('no suggested word is in two commands, and each is already clean', () => {
    const all = VOICE_COMMANDS.flatMap((c) => DEFAULT_COMMAND_WORDS[c]);
    expect(new Set(all).size).toBe(all.length);
    for (const w of all) expect(normalizeCommandWord(w)).toBe(w);
  });

  it('apply when the person changed nothing', () => {
    expect(effectiveCommandWords({})).toEqual(
      Object.fromEntries(VOICE_COMMANDS.map((c) => [c, [...DEFAULT_COMMAND_WORDS[c]]])),
    );
    expect(isDefaultWord('next', 'done')).toBe(true);
    expect(isDefaultWord('next', 'weiter')).toBe(false);
  });
});

describe('normalizeCommandWord', () => {
  it.each([
    ['  Next ', 'next'],
    ['"Weiter."', 'weiter'],
    ['Move   on!', 'move on'],
    ['SAVE\tNOTE', 'save note'],
    ['Terminé', 'terminé'],
    ['ZURÜCK', 'zurück'],
    ['(o’clock)', 'o’clock'],
    ['c++', 'c++'],
    ['x-ray', 'x-ray'],
    ['  التالي؟ ', 'التالي'],
    ['حفظ  الملاحظة', 'حفظ الملاحظة'],
  ])('%j -> %j', (raw, want) => {
    expect(normalizeCommandWord(raw)).toBe(want);
  });

  it('joins a decomposed accent (NFD) into one letter', () => {
    const nfd = 'terminé'.normalize('NFD');
    expect(nfd.length).toBe(8);
    expect(normalizeCommandWord(nfd)).toBe('terminé');
  });

  it('gives null for empty, marks only, too long and non-text', () => {
    expect(normalizeCommandWord('')).toBeNull();
    expect(normalizeCommandWord('  ...!? ')).toBeNull();
    expect(normalizeCommandWord('a'.repeat(MAX_COMMAND_WORD_LENGTH))).toBe('a'.repeat(MAX_COMMAND_WORD_LENGTH));
    expect(normalizeCommandWord('a'.repeat(MAX_COMMAND_WORD_LENGTH + 1))).toBeNull();
    expect(normalizeCommandWord(42)).toBeNull();
    expect(normalizeCommandWord(null)).toBeNull();
  });

  it('normalizeWordList drops empty and repeated words and keeps the limit', () => {
    expect(normalizeWordList(['Next', 'next.', '', '  ', 'weiter', 7])).toEqual(['next', 'weiter']);
    expect(normalizeWordList('next')).toEqual([]);
    const many = Array.from({ length: 30 }, (_, i) => `word ${i}`);
    expect(normalizeWordList(many)).toHaveLength(MAX_WORDS_PER_COMMAND);
  });
});

describe('stored words', () => {
  it('keeps known commands only and drops empty lists', () => {
    expect(cleanStoredWords({ next: ['Weiter'], bogus: ['x'], save: [] })).toEqual({ next: ['weiter'] });
    expect(cleanStoredWords(null)).toEqual({});
    expect(cleanStoredWords('next')).toEqual({});
    expect(cleanStoredWords({ next: 'weiter' })).toEqual({});
  });

  it('gives a word held by two lists to one command (save before next)', () => {
    expect(cleanStoredWords({ next: ['done', 'weiter'], save: ['done'] })).toEqual({
      save: ['done'],
      next: ['weiter'],
    });
  });

  it('an own list replaces the suggested words of that command only', () => {
    const lists = effectiveCommandWords({ next: ['weiter', 'next'] });
    expect(lists.next).toEqual(['weiter', 'next']);
    expect(lists.back).toEqual(['go back', 'previous field']);
    expect(usesDefaults({ next: ['weiter'] }, 'next')).toBe(false);
    expect(usesDefaults({ next: ['weiter'] }, 'back')).toBe(true);
  });

  it('a suggested word another command holds is not used twice', () => {
    // "stop" was given to next and the stop list was lost: the person's own choice keeps it.
    const lists = effectiveCommandWords({ next: ['stop'] });
    expect(lists.stop).toEqual(['cancel']);
    expect(lists.next).toEqual(['stop']);
  });
});

describe('editing', () => {
  it('adds a word at the end of the command, starting from the suggested words', () => {
    const r = addCommandWord({}, 'next', ' Weiter! ');
    expect(r).toEqual({ ok: true, word: 'weiter', stored: { next: [...DEFAULT_COMMAND_WORDS.next, 'weiter'] } });
  });

  it('refuses empty, too long, repeated, full and another command’s word', () => {
    expect(addCommandWord({}, 'next', '  ')).toEqual({ ok: false, reason: 'empty' });
    expect(addCommandWord({}, 'next', 'a'.repeat(MAX_COMMAND_WORD_LENGTH + 1))).toEqual({ ok: false, reason: 'tooLong' });
    expect(addCommandWord({}, 'next', 'Done')).toEqual({ ok: false, reason: 'duplicate' });
    // A user word equal to a suggested stop or redo word is refused while that command holds it.
    expect(addCommandWord({}, 'next', 'stop')).toEqual({ ok: false, reason: 'otherCommand', other: 'stop' });
    expect(addCommandWord({}, 'save', 'restart')).toEqual({ ok: false, reason: 'otherCommand', other: 'redo' });
    const full = { next: Array.from({ length: MAX_WORDS_PER_COMMAND }, (_, i) => `w${i}`) };
    expect(addCommandWord(full, 'next', 'one more')).toEqual({ ok: false, reason: 'full' });
  });

  it('a word removed from one command can be given to another', () => {
    const removed = removeCommandWord({}, 'stop', 'stop');
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(effectiveCommandWords(removed.stored).stop).toEqual(['cancel']);
    const moved = addCommandWord(removed.stored, 'next', 'stop');
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(effectiveCommandWords(moved.stored).next).toContain('stop');
    // Detection follows: "stop" now moves on.
    expect(find('the plan is clear stop', moved.stored)?.command).toBe('next');
  });

  it('removes suggested words too, but never the last word of a command', () => {
    const a = removeCommandWord({}, 'back', 'previous field');
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(effectiveCommandWords(a.stored).back).toEqual(['go back']);
    expect(removeCommandWord(a.stored, 'back', 'go back')).toEqual({ ok: false, reason: 'last' });
    expect(removeCommandWord({}, 'back', 'weiter')).toEqual({ ok: false, reason: 'missing' });
  });

  it('restores the suggested words of one command, or of all', () => {
    let stored: StoredCommandWords = { next: ['weiter'], back: ['zurück'] };
    stored = restoreDefaultWords(stored, 'next');
    expect(stored).toEqual({ back: ['zurück'] });
    expect(restoreDefaultWords(stored)).toEqual({});
  });

  it('restoring takes back a suggested word another command holds now', () => {
    // "go back" left the back command and went to save; restoring back brings it home.
    const stored: StoredCommandWords = { back: ['zurück'], save: ['save note', 'go back'] };
    const restored = restoreDefaultWords(stored, 'back');
    expect(restored).toEqual({ save: ['save note'] });
    expect(effectiveCommandWords(restored).back).toEqual(['go back', 'previous field']);
    // A list left empty by that uses its suggested words again.
    expect(restoreDefaultWords({ back: ['zurück'], save: ['go back'] }, 'back')).toEqual({});
  });
});

describe('starting words per language', () => {
  it('exist for de, es, fr and ar, a handful per command, clean and without clashes', () => {
    expect(STARTING_LANGUAGES.sort()).toEqual(['ar', 'de', 'es', 'fr']);
    for (const lang of STARTING_LANGUAGES) {
      const all = VOICE_COMMANDS.flatMap((c) => STARTING_WORDS[lang][c]);
      expect(new Set(all).size).toBe(all.length);
      for (const c of VOICE_COMMANDS) {
        expect(STARTING_WORDS[lang][c].length).toBeGreaterThan(0);
        for (const w of STARTING_WORDS[lang][c]) expect(normalizeCommandWord(w)).toBe(w);
      }
    }
  });

  it('startingLanguageOf reads a language tag', () => {
    expect(startingLanguageOf('de')).toBe('de');
    expect(startingLanguageOf('de-AT')).toBe('de');
    expect(startingLanguageOf('FR_ca')).toBe('fr');
    expect(startingLanguageOf('en')).toBeNull();
    expect(startingLanguageOf(undefined)).toBeNull();
  });

  it('adds a language to every command and keeps the suggested words', () => {
    const { stored, added } = addStartingWords({}, 'de');
    const lists = effectiveCommandWords(stored);
    expect(added).toBe(VOICE_COMMANDS.reduce((n, c) => n + STARTING_WORDS.de[c].length, 0));
    expect(lists.next).toEqual([...DEFAULT_COMMAND_WORDS.next, 'weiter', 'nächstes', 'fertig']);
    expect(lists.back).toEqual(['go back', 'previous field', 'zurück']);
    // Twice adds nothing more.
    expect(addStartingWords(stored, 'de').added).toBe(0);
  });

  it('leaves out a word another command holds (fr and de both say "pause")', () => {
    const de = addStartingWords({}, 'de').stored;
    const moved = addCommandWord(removeOk(de, 'stop', 'pause'), 'redo', 'pause');
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    const fr = addStartingWords(moved.stored, 'fr');
    const lists = effectiveCommandWords(fr.stored);
    expect(lists.stop).not.toContain('pause');
    expect(lists.redo).toContain('pause');
    expect(lists.stop).toContain('arrête');
  });
});

function removeOk(stored: StoredCommandWords, command: VoiceCommand, word: string): StoredCommandWords {
  const r = removeCommandWord(stored, command, word);
  if (!r.ok) throw new Error(`could not remove ${word}`);
  return r.stored;
}

describe('patterns', () => {
  it('escapeRegExp makes user text literal', () => {
    for (const w of ['c++', 'a.b', '(x)', 'what?', '[y]', 'a|b', '$1', 'back\\slash']) {
      expect(new RegExp(`^${escapeRegExp(w)}$`).test(w)).toBe(true);
    }
  });

  it('a word like "c++" does not break the pattern and matches as written', () => {
    const regex = buildCommandRegex(['c++', 'a|b', 'x*']);
    expect(regex).not.toBeNull();
    expect(regex!.test('I like c++')).toBe(true);
    expect(regex!.test('I like c')).toBe(false);
    expect(regex!.test('I like a')).toBe(false);
    expect(regex!.test('I like a|b.')).toBe(true);
    expect(regex!.test('I like xxx')).toBe(false);
    expect(regex!.test('I like x*')).toBe(true);
  });

  it('an empty list gives no pattern and finds nothing', () => {
    expect(buildCommandRegex([])).toBeNull();
    expect(buildCommandRegex(['', '  '])).toBeNull();
    const none = { next: null, back: null, stop: null, redo: null, save: null };
    expect(findCommandAtEnd('next', none)).toBeNull();
    expect(findCommandAtEnd('', defaults)).toBeNull();
  });
});

describe('findCommandAtEnd', () => {
  it('finds each suggested command at the end, with the text before it', () => {
    expect(find('Left carpal tunnel release next')).toEqual({
      command: 'next',
      word: 'next',
      index: 27,
      before: 'Left carpal tunnel release ',
    });
    expect(find('Left knee go back')?.command).toBe('back');
    expect(find('Left knee go back')?.word).toBe('go back');
    expect(find('oops stop')?.command).toBe('stop');
    expect(find('wrong words start over')?.command).toBe('redo');
    expect(find('all good, save note.')?.command).toBe('save');
  });

  it('ignores case and marks after the word, and spaces inside a phrase', () => {
    expect(find('Plan noted. NEXT!')?.word).toBe('NEXT');
    expect(find('Plan noted, Move   On...  ')?.word).toBe('Move   On');
    expect(find('fine "done"')?.command).toBe('next');
  });

  it('matches whole words only, at the end only', () => {
    expect(find('the wound was undone')).toBeNull();
    expect(find('nextgen implant')).toBeNull();
    expect(find('next the wound was closed')).toBeNull();
    expect(find('done')?.index).toBe(0);
  });

  it('the longer of two matches wins ("full stop" as a next word beats "stop")', () => {
    const added = addCommandWord({}, 'next', 'full stop');
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(find('closed in layers full stop', added.stored)?.command).toBe('next');
    expect(find('closed in layers stop', added.stored)?.command).toBe('stop');
  });

  it('"go back" is one command, not "back" with "go" left in the text', () => {
    expect(find('the plan go back')?.before).toBe('the plan ');
  });

  it('finds only the commands asked for (Hands-Free listens for next and back)', () => {
    expect(find('oops stop', {}, ['next', 'back'])).toBeNull();
    expect(find('pain in the knee go back', {}, ['next', 'back'])?.command).toBe('back');
  });

  it('plain "back" is not a suggested word: "lower back" stays in the note', () => {
    expect(find('pain in the lower back', {}, ['next', 'back'])).toBeNull();
    expect(find('pain in the lower back', { back: ['back'] }, ['next', 'back'])?.command).toBe('back');
  });

  it('own words work with accents, umlauts and Arabic', () => {
    const de = addStartingWords({}, 'de').stored;
    expect(find('Kniegelenk links zurück', de)?.command).toBe('back');
    expect(find('Kniegelenk links Zurück.', de)?.word).toBe('Zurück');
    expect(find('Befund unauffällig nächstes', de)?.command).toBe('next');
    const fr = addStartingWords({}, 'fr').stored;
    expect(find('genou gauche terminé', fr)?.command).toBe('next');
    expect(find('genou gauche TERMINÉ', fr)?.command).toBe('next');
    expect(find('genou gauche enregistrer la note', fr)?.command).toBe('save');
    const ar = addStartingWords({}, 'ar').stored;
    expect(find('كسر في الساق التالي', ar)).toEqual({
      command: 'next',
      word: 'التالي',
      index: 13,
      before: 'كسر في الساق ',
    });
    expect(find('كسر في الساق، حفظ الملاحظة؟', ar)?.command).toBe('save');
    // A word glued to another Arabic word is not a command.
    expect(find('كسرالتالي', ar)).toBeNull();
  });

  it('text with a decomposed accent still matches a word kept in NFC', () => {
    const fr = addStartingWords({}, 'fr').stored;
    const heard = 'genou gauche terminé'.normalize('NFD');
    const m = find(heard, fr);
    expect(m?.command).toBe('next');
    expect(m?.before).toBe('genou gauche ');
  });
});

describe('quotedWords', () => {
  it('quotes words for the hints', () => {
    expect(quotedWords(['next', 'done', 'finished'], 2)).toBe('"next" "done"');
    expect(quotedWords([])).toBe('');
  });
});
