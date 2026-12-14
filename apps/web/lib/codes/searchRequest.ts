// lib/codes/searchRequest.ts
//
// GET /api/codes/search?system=<list name or system URI>&q=<text>[&limit=<1-50>] (OpenEMR plan,
// P4-F). The route only reads the session and passes it here, so the rules are tested without a
// server:
//
//   no session (signed out, pending or denied account)  401 { error }
//   system missing or not a list Firstline searches      400 { error, systems }
//   q shorter than 2 characters                          200 { system, results: [] }, no query
//   otherwise                                            200 { system, results: [{ code, display }] }
//
// Any approved account may search, as with /api/icd10/search: code lists are public reference
// data, not patient data. Ranking is searchCodes' (code matches, then shortest names first).
//
// Relative imports only (see systems.ts).

import { MIN_QUERY_LENGTH, searchCodes, type CodeSearchResult, type Queryable } from "./search";
import { CODE_LISTS, findCodeList } from "./systems";

export const SEARCH_DEFAULT_LIMIT = 20;
export const SEARCH_MAX_LIMIT = 50;

export interface CodeSearchResponseBody {
  /** Canonical system URI of the list searched. */
  system: string;
  results: CodeSearchResult[];
}

export type CodeSearchReply =
  | { status: 200; body: CodeSearchResponseBody }
  | { status: 400 | 401 | 500; body: { error: string; systems?: string[] } };

function readLimit(raw: string | null): number {
  const n = raw ? Number.parseInt(raw, 10) : NaN;
  if (!Number.isFinite(n)) return SEARCH_DEFAULT_LIMIT;
  return Math.min(Math.max(n, 1), SEARCH_MAX_LIMIT);
}

export async function codeSearchReply(
  session: unknown,
  params: URLSearchParams,
  client: Queryable,
): Promise<CodeSearchReply> {
  if (!session) return { status: 401, body: { error: "Unauthorized" } };

  const list = findCodeList(params.get("system"));
  if (!list) {
    return {
      status: 400,
      body: {
        error: "Unknown code system",
        systems: Object.values(CODE_LISTS).flatMap((l) => [l.name, l.system]),
      },
    };
  }

  const q = params.get("q") ?? "";
  if (q.trim().length < MIN_QUERY_LENGTH) {
    return { status: 200, body: { system: list.system, results: [] } };
  }

  try {
    const results = await searchCodes(client, q, {
      system: list.system,
      limit: readLimit(params.get("limit")),
    });
    return { status: 200, body: { system: list.system, results } };
  } catch (err) {
    console.error(`[codes/search] ${list.name}:`, err);
    return { status: 500, body: { error: "Code search failed" } };
  }
}
