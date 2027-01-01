// apps/mobile/src/testing/everyTextReader.ts
// A reader for tests that "translates" every text it is asked for: the English between « and ».
// With it a screen shows which of its texts went through the reader (marked for translation)
// and which did not: a fixed text must come out between the marks, and a name, what a person
// typed, a record number and a sentence the server sent must come out bare.
//
// It is stricter than a real catalog: a real one holds only the marked texts, this one answers
// for anything, so a text that must never be looked up shows at once when it is.
import { CONTEXT_MARK, setActiveI18n, setLanguage, type Catalog } from '@firstline/shared/i18n';

const OPEN = '«';
const CLOSE = '»';

/** A text as the reader gives it back. */
export const read = (text: string): string => `${OPEN}${text}${CLOSE}`;

/** A catalog that holds an entry for every key: the key's English between the marks. */
export function everyTextCatalog(): Catalog {
  const entry = (key: string) => read(key.split(CONTEXT_MARK)[0]);
  return new Proxy(
    {},
    {
      get: (_target, key) => (typeof key === 'string' ? entry(key) : undefined),
      has: () => true,
      getOwnPropertyDescriptor: (_target, key) =>
        typeof key === 'string' ? { value: entry(key), configurable: true, enumerable: true, writable: true } : undefined,
    },
  ) as Catalog;
}

/** Makes the reader the screen's language (German: left to right) until `stopReading()`. */
export function readEveryText(lang: 'de' | 'ar' = 'de'): void {
  setLanguage(lang, everyTextCatalog());
}

export function stopReading(): void {
  setActiveI18n(null);
}

/** What is left of a drawn text once everything that went through the reader is taken out. */
export function outsideReader(text: string): string {
  let depth = 0;
  let out = '';
  for (const ch of text) {
    if (ch === OPEN) depth += 1;
    else if (ch === CLOSE) depth = Math.max(0, depth - 1);
    else if (depth === 0) out += ch;
  }
  return out;
}

/** True when a text holds letters that did not go through the reader. */
export const hasBareWords = (text: string): boolean => /\p{L}/u.test(outsideReader(text));

type Json = null | string | { props?: Record<string, unknown>; children?: Json[] | null } | Json[];

/**
 * Every text a rendered tree draws or speaks: its text nodes (the pieces of one Text joined, as
 * they are read) and its accessibility labels and placeholders.
 */
export function drawnTexts(tree: Json): string[] {
  const out: string[] = [];
  const walk = (node: Json): void => {
    if (node === null) return;
    if (typeof node === 'string') {
      out.push(node);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    for (const name of ['accessibilityLabel', 'placeholder', 'accessibilityHint']) {
      const value = node.props?.[name];
      if (typeof value === 'string' && value !== '') out.push(value);
    }
    const children = node.children ?? [];
    if (children.length > 0 && children.every((c) => typeof c === 'string')) out.push(children.join(''));
    else children.forEach(walk);
  };
  walk(tree);
  return out;
}
