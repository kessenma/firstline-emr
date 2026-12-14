// packages/shared/src/clinical/codeSearch.ts
// Code search over a list held in memory: the phone's small offline ICD-10-CM list (Q42).
// It follows the server's search (apps/web/lib/codes/query.ts and search.ts) so a query finds
// the same codes in the same order wherever they are in both lists:
//
// - A code typed with or without the dot (E11.9, E119, e11) matches code prefixes.
// - Words match the start of words in the title, all of them, in any order ("diab type 2").
// - Code matches come first, in code order; then title matches, shortest title first (Q30),
//   then by code. At most 50 results.
//
// Pure: no React, no fetch. Tested in codeSearch.test.ts.

export interface CodeEntry {
  code: string;
  display: string;
}

export interface CodeQuery {
  /** Dotted code prefix (E11.9, E11, E1), or null. */
  codePrefix: string | null;
  /** Lower-case words, letters and digits only. */
  words: string[];
}

export const CODE_SEARCH_MIN_LENGTH = 2;
export const CODE_SEARCH_LIMIT = 50;

const MAX_QUERY_LENGTH = 200;
const MAX_WORDS = 8;
// Same rules as the server: a letter, then up to six letters or digits, with a digit within the
// first three characters ("diab" is a word, "E11" a code).
const CODE_LIKE = /^[A-Z][0-9A-Z]{1,6}$/;
const DIGIT_EARLY = /^.[A-Z]?[0-9]/;
const WORD_SPLIT = /[^\p{L}\p{N}]+/u;

/** What someone typed → a code prefix and/or words. Same result as the server's parser. */
export function parseCodeQuery(raw: string): CodeQuery {
  const q = (raw ?? "").normalize("NFKC").trim().slice(0, MAX_QUERY_LENGTH);

  let codePrefix: string | null = null;
  const bare = q.replace(/[\s.]/g, "").toUpperCase();
  if (CODE_LIKE.test(bare) && DIGIT_EARLY.test(bare) && !/\s/.test(q)) {
    codePrefix = bare.length > 3 ? `${bare.slice(0, 3)}.${bare.slice(3)}` : bare;
  }

  const words = Array.from(new Set(q.toLowerCase().split(WORD_SPLIT).filter(Boolean))).slice(
    0,
    MAX_WORDS,
  );
  return { codePrefix, words };
}

/** A list prepared once for repeated searches (lower-case title words, sorted by code). */
export interface CodeIndex {
  entries: readonly CodeEntry[];
  /** Per entry, the distinct lower-case words of its title. */
  words: readonly (readonly string[])[];
}

const byCode = (a: CodeEntry, b: CodeEntry) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0);

export function buildCodeIndex(entries: readonly CodeEntry[]): CodeIndex {
  const sorted = [...entries].sort(byCode);
  return {
    entries: sorted,
    words: sorted.map((e) =>
      Array.from(new Set(e.display.normalize("NFKC").toLowerCase().split(WORD_SPLIT).filter(Boolean))),
    ),
  };
}

/**
 * Parses the list format the phone ships: one `CODE<TAB>title` per line. Lines that don't fit
 * (empty, no tab) are skipped.
 */
export function parseCodeLines(text: string): CodeEntry[] {
  const out: CodeEntry[] = [];
  for (const line of text.split("\n")) {
    const tab = line.indexOf("\t");
    if (tab <= 0) continue;
    const code = line.slice(0, tab).trim();
    const display = line.slice(tab + 1).trim();
    if (code && display) out.push({ code, display });
  }
  return out;
}

function matchesWords(titleWords: readonly string[], words: readonly string[]): boolean {
  return words.every((w) => titleWords.some((t) => t.startsWith(w)));
}

/** Search a prepared list the way the server searches its table. */
export function searchCodeIndex(
  index: CodeIndex,
  query: string,
  limit: number = CODE_SEARCH_LIMIT,
): CodeEntry[] {
  if (!query || query.trim().length < CODE_SEARCH_MIN_LENGTH) return [];
  const max = Math.max(1, Math.floor(limit));
  const { codePrefix, words } = parseCodeQuery(query);
  const results: CodeEntry[] = [];
  const seen = new Set<string>();

  if (codePrefix) {
    // entries are in code order already.
    for (const e of index.entries) {
      if (results.length >= max) break;
      if (e.code.startsWith(codePrefix)) {
        results.push(e);
        seen.add(e.code);
      }
    }
  }

  if (words.length > 0 && results.length < max) {
    const hits: CodeEntry[] = [];
    index.entries.forEach((e, i) => {
      if (matchesWords(index.words[i], words)) hits.push(e);
    });
    hits.sort((a, b) => a.display.length - b.display.length || byCode(a, b));
    // Like the server: the first `max` title matches, minus codes already listed.
    for (const e of hits.slice(0, max)) {
      if (results.length >= max) break;
      if (!seen.has(e.code)) results.push(e);
    }
  }

  return results;
}
