// apps/mobile/src/hooks/useAnesthesiaRequests.ts
// The reads behind the phone's requests for anesthesia: the chart's sheet (one patient) and
// the Theatre list's queue (one list). The rules and the words are in
// utils/anesthesia/requests.ts; this file only runs the reads.
//
// - The rows come from the phone's own table (`anesthesia_requests`, synced), so a list shows
//   without a connection.
// - With a connection the server is asked too, for what only it knows: what this person may do
//   with each request, whether they may ask, the patient's initials as a queue line names them.
//   It is asked again when a synced row changes, when the connection comes back, once a minute
//   while the screen is open, and after every move.
// - Without a connection nothing is asked and nothing is kept to send later.
//
// The callers mount this only while the anesthesia record is on (useAnesthesiaFeature), and
// pass `enabled` false while their screen is closed: then no query runs and nothing is asked.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AnesthesiaRequestResponse, AnesthesiaRequestsResponse } from '@firstline/shared/anesthesia';
import { usePowerSyncQuery } from './powersync';
import { useSyncConnection } from './powersync/useSyncStatus';
import { fetchMissionRequests, fetchPatientRequests } from '../services/anesthesiaRequests';
import {
  OPEN_REQUEST_COUNTS_SQL,
  REQUESTS_OF_PATIENT_SQL,
  REQUESTS_OF_SCOPE_SQL,
  inValues,
  initialsByPatient,
  keepNewer,
  patientNamesSql,
  requestScopeKey,
  requestsFromSyncRows,
  requestsOnPhone,
  syncedSignature,
  type RequestOnPhone,
  type ServerPhase,
} from '../utils/anesthesia/requests';
import { num, text, type Row } from '../utils/anesthesia/rows';

/** How often an open screen asks the server again (the web's queue reads at this pace). */
export const REQUESTS_PACE_MS = 60_000;
/** How often "4 min ago" is read again (the web's pace). */
export const REQUESTS_AGE_PACE_MS = 30_000;

export type RequestsScope = { kind: 'patient'; patientId: string } | { kind: 'list'; missionId: string | null };

export interface RequestsOnPhone {
  /** Every request of the patient or the list, each in its newest version. */
  items: RequestOnPhone[];
  server: ServerPhase;
  /** Whether this person may ask for this patient now: what the server said, null before it has. */
  mayAsk: boolean | null;
  /** The patient's list gets its anesthesia from local staff: what the server said, null before it has. */
  localStaff: boolean | null;
  /** The moment the ages are read at. */
  now: Date;
  /** Initials by patient from the phone's own patient list (a list's queue only). */
  initials: ReadonlyMap<string, string>;
  /** Asks the server again now. Resolves when its answer is in. */
  reload: () => Promise<void>;
  /** Takes the server's answer to a move as the newest word on that request. */
  apply: (answer: AnesthesiaRequestResponse) => void;
}

const keyOf = (scope: RequestsScope) => (scope.kind === 'patient' ? `patient:${scope.patientId}` : `list:${requestScopeKey(scope.missionId)}`);

export function useAnesthesiaRequests(scope: RequestsScope, enabled = true): RequestsOnPhone {
  const { isConnected } = useSyncConnection();
  const key = keyOf(scope);
  const on = enabled && (scope.kind === 'list' || scope.patientId !== '');

  const rows = usePowerSyncQuery<Row>(
    scope.kind === 'patient' ? REQUESTS_OF_PATIENT_SQL : REQUESTS_OF_SCOPE_SQL,
    [scope.kind === 'patient' ? scope.patientId : requestScopeKey(scope.missionId)],
    { enabled: on },
  );
  const synced = useMemo(() => requestsFromSyncRows(rows.data), [rows.data]);
  const signature = syncedSignature(synced);

  // A queue line names the patient by initials; the chart's sheet has the chart around it.
  const patientIds = useMemo(() => (scope.kind === 'list' ? [...new Set(synced.map((r) => r.patientId))].sort() : []), [scope.kind, synced]);
  const names = usePowerSyncQuery<Row>(patientNamesSql(patientIds.length), inValues(patientIds), { enabled: on && patientIds.length > 0 });
  const initials = useMemo(() => initialsByPatient(names.data), [names.data]);

  const [answer, setAnswer] = useState<{ key: string; data: AnesthesiaRequestsResponse } | null>(null);
  const [failure, setFailure] = useState<{ key: string; status: number; message: string } | null>(null);

  // The question as it stands now, for a reload asked from a press long after the last render.
  const asking = useRef({ key, scope });
  asking.current = { key, scope };
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const read = useCallback(async () => {
    const asked = asking.current;
    const res = asked.scope.kind === 'patient' ? await fetchPatientRequests(asked.scope.patientId) : await fetchMissionRequests(asked.scope.missionId);
    // An answer to a question the screen no longer asks is not this screen's.
    if (!live.current || asking.current.key !== asked.key) return;
    if (res.ok) {
      setAnswer((old) => ({ key: asked.key, data: keepNewer(old?.key === asked.key ? old.data : null, res.data) }));
      setFailure(null);
    } else {
      setFailure({ key: asked.key, status: res.status, message: res.message });
    }
  }, []);

  useEffect(() => {
    if (!on || !isConnected) return;
    void read();
    const timer = setInterval(() => void read(), REQUESTS_PACE_MS);
    return () => clearInterval(timer);
    // `signature`: a synced row changed, so what the server said of it may be old.
  }, [on, isConnected, key, signature, read]);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!on) return;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), REQUESTS_AGE_PACE_MS);
    return () => clearInterval(timer);
  }, [on]);

  const mine = on && answer?.key === key ? answer.data : null;
  const failed = on && failure?.key === key ? failure : null;
  const server = useMemo<ServerPhase>(() => {
    if (!isConnected) return { phase: 'no_connection' };
    if (failed) return failed.status === 0 ? { phase: 'no_connection' } : { phase: 'refused', message: failed.message };
    return mine ? { phase: 'ready' } : { phase: 'loading' };
  }, [isConnected, failed, mine]);
  // The server's answer counts only while the phone is in touch with it.
  const usable = server.phase === 'ready' ? mine : null;
  const items = useMemo(() => (on ? requestsOnPhone(synced, usable) : []), [on, synced, usable]);

  const reload = useCallback(async () => {
    if (!on || !isConnected) return;
    await read();
    if (live.current) setNow(new Date());
  }, [on, isConnected, read]);

  const apply = useCallback((res: AnesthesiaRequestResponse) => {
    setAnswer((old) => {
      if (!old || old.key !== asking.current.key) return old;
      const known = old.data.requests.some((r) => r.id === res.request.id);
      const requests = known ? old.data.requests.map((r) => (r.id === res.request.id ? res.request : r)) : [...old.data.requests, res.request];
      return { key: old.key, data: { ...old.data, requests, about: { ...old.data.about, [res.request.id]: res.about } } };
    });
  }, []);

  return useMemo(
    () => ({
      items,
      server,
      mayAsk: usable && typeof usable.mayAsk === 'boolean' ? usable.mayAsk : null,
      localStaff: usable && typeof usable.localStaff === 'boolean' ? usable.localStaff : null,
      now,
      initials,
      reload,
      apply,
    }),
    [items, server, usable, now, initials, reload, apply],
  );
}

/** How many requests are open on each list this phone holds, by list key. No server is asked. */
export function useOpenRequestCounts(enabled = true): ReadonlyMap<string, number> {
  const rows = usePowerSyncQuery<Row>(OPEN_REQUEST_COUNTS_SQL, [], { enabled });
  return useMemo(() => {
    const out = new Map<string, number>();
    if (!enabled) return out;
    for (const r of rows.data ?? []) {
      const scopeKey = text(r.scope_key);
      const n = num(r.n);
      if (scopeKey && n !== null && n > 0) out.set(scopeKey, Math.floor(n));
    }
    return out;
  }, [enabled, rows.data]);
}
