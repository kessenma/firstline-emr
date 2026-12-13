// lib/codes/search.ts
//
// Code search over `code_concepts` (OpenEMR plan, D16). Matches a code prefix, typed with or
// without the dot (E11.9 and E119 both find E11.9), or words that start words of the display,
// in any order ("diab type 2" finds "Type 2 diabetes mellitus …").
//
// Code matches come first, in code order; then display matches, shortest display first (the
// general entry before its many qualified children). Word matching uses the GIN index on
// to_tsvector('simple', display); the code prefix is a LIKE on at most one system's rows.
//
// The caller passes the connection (the route passes `pool` from @/db) so this file stays free
// of `@/` imports and can be tested against any database.

import { likePrefix, parseCodeQuery } from "./query";

export interface Queryable {
  query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }>;
}

export interface CodeSearchResult {
  code: string;
  display: string;
}

export interface CodeSearchOptions {
  system: string;
  limit?: number;
}

export const MIN_QUERY_LENGTH = 2;
export const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

export async function searchCodes(
  client: Queryable,
  query: string,
  { system, limit = DEFAULT_LIMIT }: CodeSearchOptions,
): Promise<CodeSearchResult[]> {
  if (!query || query.trim().length < MIN_QUERY_LENGTH) return [];
  const max = Math.min(Math.max(1, Math.floor(limit)), MAX_LIMIT);
  const { codePrefix, tsQuery } = parseCodeQuery(query);

  const results: CodeSearchResult[] = [];
  const seen = new Set<string>();
  const add = (rows: unknown[]) => {
    for (const row of rows as CodeSearchResult[]) {
      if (results.length >= max || seen.has(row.code)) continue;
      seen.add(row.code);
      results.push({ code: row.code, display: row.display });
    }
  };

  if (codePrefix) {
    const { rows } = await client.query(
      `SELECT code, display FROM code_concepts
        WHERE system = $1 AND code LIKE $2
        ORDER BY code
        LIMIT $3`,
      [system, likePrefix(codePrefix), max],
    );
    add(rows);
  }

  if (tsQuery && results.length < max) {
    const { rows } = await client.query(
      `SELECT code, display FROM code_concepts
        WHERE system = $1 AND to_tsvector('simple', display) @@ to_tsquery('simple', $2)
        ORDER BY length(display), code
        LIMIT $3`,
      [system, tsQuery, max],
    );
    add(rows);
  }

  return results;
}
