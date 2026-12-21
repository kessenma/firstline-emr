// apps/mobile/src/utils/profileLog.ts
// The signed-in person's profile log on the Profile screen: a collapsed section that loads the
// newest entries when first opened and older ones with "Show more"
// (GET /api/user-profile-logs/{userId}?limit=&cursor=). Lines come from @firstline/shared/user
// so the phone and the web say the same thing.

import {
  appendLogPage,
  formatLogTime,
  parseLogPage,
  profileLogLines,
  profileLogPath,
  type ProfileLogEntry,
  type ProfileLogPage,
} from '@firstline/shared/user';

export interface LogFetchDeps {
  fetchImpl?: typeof fetch;
}

export type LogPageResult = { ok: true; page: ProfileLogPage } | { ok: false; message: string };

/** One page of the log, newest first; `cursor` null for the first page. */
export async function fetchProfileLogPage(
  apiBase: string,
  authToken: string,
  userId: string,
  cursor: string | null,
  deps: LogFetchDeps = {},
): Promise<LogPageResult> {
  const doFetch = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(`${apiBase.replace(/\/+$/, '')}${profileLogPath(userId, cursor)}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
  } catch {
    return { ok: false, message: 'No connection to the server. Try again when you are online.' };
  }
  if (!res.ok) return { ok: false, message: 'Could not load the history. Try again.' };
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { ok: true, page: parseLogPage(body) };
}

export interface ProfileLogState {
  entries: ProfileLogEntry[];
  nextCursor: string | null;
  /** A first page has arrived (an empty log then says so). */
  loaded: boolean;
  loading: boolean;
  error: string | null;
}

export const initialLogState: ProfileLogState = {
  entries: [],
  nextCursor: null,
  loaded: false,
  loading: false,
  error: null,
};

export type ProfileLogAction =
  | { type: 'start' }
  | { type: 'page'; page: ProfileLogPage; first: boolean }
  | { type: 'error'; message: string }
  | { type: 'reset' };

export function profileLogReducer(state: ProfileLogState, action: ProfileLogAction): ProfileLogState {
  switch (action.type) {
    case 'start':
      return { ...state, loading: true, error: null };
    case 'page':
      return {
        entries: action.first ? action.page.logs : appendLogPage(state.entries, action.page),
        nextCursor: action.page.nextCursor,
        loaded: true,
        loading: false,
        error: null,
      };
    case 'error':
      return { ...state, loading: false, error: action.message };
    case 'reset':
      return initialLogState;
    default:
      return state;
  }
}

/** What the section shows for one entry. */
export interface LogRow {
  id: string;
  when: string;
  lines: string[];
}

export function logRows(entries: readonly ProfileLogEntry[], viewerId: string | null | undefined): LogRow[] {
  return entries
    .map((e) => ({ id: e.id, when: formatLogTime(e.changedAt), lines: profileLogLines(e, { viewerId }) }))
    .filter((r) => r.lines.length > 0);
}
