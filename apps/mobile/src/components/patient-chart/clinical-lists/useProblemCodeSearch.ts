// apps/mobile/src/components/patient-chart/clinical-lists/useProblemCodeSearch.ts
// State for the problem form's ICD-10 code search (Q42). Results from the list on the phone
// show at once (works offline); a moment after typing stops, the server's full list is asked
// and its answer replaces them for the same query. A failed request changes nothing on screen.
//
// Call it in the sheet component's body (outside the sheet's Portal) and pass plain values in.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PhoneCodeList } from '@firstline/shared/org';
import { getApiUrl } from '../../../config';
import { TokenStorage } from '../../../services/TokenStorage';
import {
  chooseCodeResults,
  fetchServerCodes,
  isSearchableQuery,
  offlineCodeCount,
  searchOfflineCodes,
  type CodeEntry,
  type CodeResultSource,
  type ServerAnswer,
} from '../../../utils/icd10Codes';

export const SERVER_SEARCH_DELAY_MS = 350;

export interface ProblemCodeSearchDeps {
  /** Ask the server; null when it can't be reached. */
  fetchCodes: (query: string) => Promise<CodeEntry[] | null>;
}

const defaultDeps: ProblemCodeSearchDeps = {
  fetchCodes: (query) =>
    fetchServerCodes(query, { apiBase: getApiUrl(), token: TokenStorage.getAuthToken() }),
};

export interface ProblemCodeSearch {
  query: string;
  setQuery: (q: string) => void;
  /** Long enough to search (2+ characters). */
  searchable: boolean;
  results: CodeEntry[];
  source: CodeResultSource;
  /** Waiting for the server's answer to this query. */
  checking: boolean;
  offlineCount: number;
  /** The organization's offline list (Q93). */
  codeList: PhoneCodeList;
  clear: () => void;
}

/**
 * `active` is false while the form is closed or isn't a problem: the search resets.
 * `codeList` is the organization's offline list (Q93); the common codes when unknown.
 */
export function useProblemCodeSearch(
  active: boolean,
  overrides: Partial<ProblemCodeSearchDeps> = {},
  codeList: PhoneCodeList = 'common',
): ProblemCodeSearch {
  const depsRef = useRef<ProblemCodeSearchDeps>({ ...defaultDeps, ...overrides });
  depsRef.current = { ...defaultDeps, ...overrides };

  const [query, setQuery] = useState('');
  const [server, setServer] = useState<ServerAnswer | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!active) {
      setQuery('');
      setServer(null);
      setChecking(false);
    }
  }, [active]);

  const searchable = isSearchableQuery(query);
  const offline = useMemo(
    () => (searchable ? searchOfflineCodes(query, undefined, codeList) : []),
    [query, searchable, codeList],
  );

  useEffect(() => {
    if (!active || !searchable) {
      setChecking(false);
      return;
    }
    let cancelled = false;
    setChecking(true);
    const timer = setTimeout(() => {
      depsRef.current
        .fetchCodes(query)
        .catch(() => null)
        .then((results) => {
          if (cancelled) return;
          if (results) setServer({ query, results });
          setChecking(false);
        });
    }, SERVER_SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, query, searchable]);

  const clear = useCallback(() => {
    setQuery('');
    setChecking(false);
  }, []);

  const chosen = chooseCodeResults(query, offline, server);
  return {
    query,
    setQuery,
    searchable,
    results: searchable ? chosen.results : [],
    source: chosen.source,
    checking,
    offlineCount: offlineCodeCount(codeList),
    codeList,
    clear,
  };
}
