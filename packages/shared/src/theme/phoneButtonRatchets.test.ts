// Ratchet for hand-drawn phone buttons (design-system plan D7/D8, Phase 5d): touchables that draw
// their own button instead of using the shared Button (apps/mobile/src/components/ui/Button.tsx).
// The count may only go down; each folder sweep (Phase 11) lowers the ceiling in the same commit.
//
// What counts as a hand-drawn button (a heuristic that can be counted, not a parser):
// - an opening `<TouchableOpacity`, `<Pressable` or `<TouchableHighlight` tag that is not
//   self-closing,
// - whose `style={...}` names a StyleSheet key (`styles.x`) that contains "button" or "btn" (any
//   case), or is exactly primary / secondary / action / destructive / confirm / cancel,
// - and that holds a `<Text` before its closing tag (a label: icon-only touchables are left out).
// List rows, cards, chips and tabs are not counted unless their style is named like a button.
// Files under components/ui (the primitives themselves), tests, __tests__ and __mocks__ are left
// out.
//
// Also counted: explicit uses of the old variant name `variant="default"` (it draws `primary`
// since 5d), so the alias can go once it reaches 0.
//
// Print the counts and the files: RATCHET_PRINT=1 bun test src/theme/phoneButtonRatchets.test.ts
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'fs';
import { join, relative, resolve } from 'path';

const repo = resolve(import.meta.dir, '../../../..');
const src = join(repo, 'apps/mobile/src');
const allowPath = join(import.meta.dir, 'phoneButtonRatchets.allow.json');
const allow: Record<string, number> = JSON.parse(readFileSync(allowPath, 'utf8'));

const SKIP_DIRS = new Set(['node_modules', '__tests__', '__mocks__', '__fixtures__']);
const SKIP_UNDER = [join(src, 'components/ui')];

function files(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !SKIP_UNDER.includes(p)) out.push(...files(p));
    } else if (/\.(tsx|jsx)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) {
      out.push(p);
    }
  }
  return out;
}

const OPEN = /<(TouchableOpacity|Pressable|TouchableHighlight)(?=[\s/>])/g;
const BUTTON_NAME = /button|btn/i;
const EXACT_NAMES = new Set(['primary', 'secondary', 'action', 'destructive', 'confirm', 'cancel']);

/** End of a JSX opening tag (index after `>`), skipping `>` inside `{...}` and strings. */
export function tagEnd(s: string, start: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let j = start + 1; j < s.length; j++) {
    const c = s[j];
    if (quote) {
      if (c === quote && s[j - 1] !== '\\') quote = null;
    } else if (c === '"' || ((c === "'" || c === '`') && depth > 0)) {
      quote = c;
    } else if (c === '{') {
      depth++;
    } else if (c === '}') {
      depth--;
    } else if (c === '>' && depth === 0) {
      return j + 1;
    }
  }
  return s.length;
}

/** The text inside `style={...}` of an opening tag ('' when there is none). */
export function styleAttr(tag: string): string {
  const m = /\sstyle=\{/.exec(tag);
  if (!m) return '';
  let depth = 0;
  for (let j = m.index + m[0].length - 1; j < tag.length; j++) {
    if (tag[j] === '{') depth++;
    else if (tag[j] === '}') {
      depth--;
      if (depth === 0) return tag.slice(m.index + m[0].length, j);
    }
  }
  return '';
}

/** Hand-drawn buttons in one file's source, as 1-based line numbers. */
export function handDrawnButtons(s: string): number[] {
  const lines: number[] = [];
  for (const m of s.matchAll(OPEN)) {
    const start = m.index!;
    const end = tagEnd(s, start);
    const tag = s.slice(start, end);
    if (tag.endsWith('/>')) continue;
    const names = [...styleAttr(tag).matchAll(/\bstyles\.(\w+)/g)].map((x) => x[1]);
    if (!names.some((n) => BUTTON_NAME.test(n) || EXACT_NAMES.has(n))) continue;
    const close = s.indexOf(`</${m[1]}>`, end);
    if (close === -1 || !s.slice(end, close).includes('<Text')) continue;
    lines.push(s.slice(0, start).split('\n').length);
  }
  return lines;
}

function count(fn: (s: string) => number) {
  const perFile: [string, number][] = [];
  let total = 0;
  for (const f of files(src)) {
    const n = fn(readFileSync(f, 'utf8'));
    if (n) {
      perFile.push([relative(repo, f), n]);
      total += n;
    }
  }
  perFile.sort((a, b) => b[1] - a[1]);
  return { total, perFile };
}

const ratchets = {
  'mobile-hand-drawn-button': {
    what: 'hand-drawn buttons (touchable + button-named style + Text) in apps/mobile/src',
    instead: 'Button from components/ui/Button (intents and sizes of plan D8)',
    fn: (s: string) => handDrawnButtons(s).length,
  },
  'mobile-button-variant-default': {
    what: 'variant="default" (old name of primary) in apps/mobile/src',
    instead: 'variant="primary", or leave variant out',
    fn: (s: string) => (s.match(/\bvariant=(?:"default"|\{['"]default['"]\})/g) || []).length,
  },
} as const;

describe('phone button ratchets (counts may only go down)', () => {
  const counts = Object.fromEntries(Object.entries(ratchets).map(([id, r]) => [id, count(r.fn)]));

  if (process.env.RATCHET_PRINT) {
    for (const [id, c] of Object.entries(counts)) {
      console.log(id, c.total);
      for (const [f, n] of c.perFile) console.log(`  ${n} ${f}`);
    }
  }

  test('every ratchet has a ceiling and every ceiling a ratchet', () => {
    expect(Object.keys(allow).sort()).toEqual(Object.keys(ratchets).sort());
  });

  test.each(Object.keys(ratchets))('%s', (id) => {
    const r = ratchets[id as keyof typeof ratchets];
    const { total, perFile } = counts[id];
    const ceiling = allow[id];
    if (total > ceiling) {
      console.error(
        `${r.what}: ${total}, ceiling ${ceiling}. New code should use ${r.instead}.\n` +
          `Most in: ${perFile.slice(0, 5).map(([f, n]) => `${f} (${n})`).join(', ')}`,
      );
    }
    if (total < ceiling) {
      console.error(
        `${r.what}: ${total}, below the ceiling ${ceiling}. Lower "${id}" to ${total} in ` +
          `${relative(repo, allowPath)} in this commit, so the number can't creep back up.`,
      );
    }
    expect(total).toBe(ceiling);
  });
});

describe('the hand-drawn button heuristic', () => {
  test('counts a touchable with a button-named style and a label', () => {
    const s = `<TouchableOpacity style={[styles.saveButton, { backgroundColor: c }]} onPress={() => a > b}>
      <Text>Save</Text>
    </TouchableOpacity>`;
    expect(handDrawnButtons(s)).toEqual([1]);
  });

  test('counts exact names such as styles.primary', () => {
    expect(handDrawnButtons('<Pressable style={styles.primary}><Text>Go</Text></Pressable>')).toEqual([1]);
  });

  test('leaves out icon-only touchables, rows and self-closing tags', () => {
    expect(handDrawnButtons('<TouchableOpacity style={styles.closeButton}><X /></TouchableOpacity>')).toEqual([]);
    expect(handDrawnButtons('<TouchableOpacity style={styles.row}><Text>Row</Text></TouchableOpacity>')).toEqual([]);
    expect(handDrawnButtons('<Pressable style={styles.button} />')).toEqual([]);
    expect(handDrawnButtons('<TouchableOpacity style={styles.primaryRow}><Text>x</Text></TouchableOpacity>')).toEqual([]);
  });
});
