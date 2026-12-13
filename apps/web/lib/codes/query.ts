// lib/codes/query.ts
//
// Turns what someone typed into a code search: a code prefix (with or without the dot) and/or
// words that must all start a word of the display, in any order. Pure, unit-tested.

export interface CodeQuery {
  /** Dotted code prefix to match with LIKE 'prefix%' (E11.9, E11, E1), or null. */
  codePrefix: string | null;
  /** Lower-case words, letters and digits only. */
  words: string[];
  /** to_tsquery('simple', …) text: every word as a prefix, all required. Null when no words. */
  tsQuery: string | null;
}

const MAX_QUERY_LENGTH = 200;
const MAX_WORDS = 8;
// ICD-10-CM: a letter, then up to six letters or digits (E11.9, C4A, S82.201A, QA0.0101). A
// digit within the first three characters tells a code from a word ("diab" is not a code).
const CODE_LIKE = /^[A-Z][0-9A-Z]{1,6}$/;
const DIGIT_EARLY = /^.[A-Z]?[0-9]/;

export function parseCodeQuery(raw: string): CodeQuery {
  const q = (raw ?? "").normalize("NFKC").trim().slice(0, MAX_QUERY_LENGTH);

  let codePrefix: string | null = null;
  const bare = q.replace(/[\s.]/g, "").toUpperCase();
  if (CODE_LIKE.test(bare) && DIGIT_EARLY.test(bare) && !/\s/.test(q)) {
    codePrefix = bare.length > 3 ? `${bare.slice(0, 3)}.${bare.slice(3)}` : bare;
  }

  const words = Array.from(
    new Set(
      q
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean),
    ),
  ).slice(0, MAX_WORDS);

  // Words hold only letters and digits, so nothing in them is tsquery syntax.
  const tsQuery = words.length > 0 ? words.map((w) => `${w}:*`).join(" & ") : null;

  return { codePrefix, words, tsQuery };
}

/** Escape LIKE wildcards in a prefix (codes never contain them; this keeps it that way). */
export function likePrefix(prefix: string): string {
  return `${prefix.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
