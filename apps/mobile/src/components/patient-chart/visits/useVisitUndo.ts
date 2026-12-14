// apps/mobile/src/components/patient-chart/visits/useVisitUndo.ts
// The undo for visits removed on this phone (Q95), for one patient: what to show for each
// (waiting for upload, undo with minutes left, offline), ticking while one is shown, and the
// restore call. Rules and messages: utils/visitUndo.ts.
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useNetInfo } from '@react-native-community/netinfo';
import { getApiUrl } from '../../../config';
import { TokenStorage } from '../../../services/TokenStorage';
import { undoOffer, visitUndoStore, type UndoOffer, type VisitUndoEntry } from '../../../utils/visitUndo';

export interface VisitUndoItem {
  entry: VisitUndoEntry;
  offer: Exclude<UndoOffer, { kind: 'gone' }>;
}

export function useVisitUndo(patientId: string): {
  items: VisitUndoItem[];
  /** Visits removed here that are still waiting on their undo: their readings stay hidden. */
  removedIds: ReadonlySet<string>;
  undo: (encounterId: string) => Promise<string | null>;
  dismiss: (encounterId: string) => void;
} {
  const all = useSyncExternalStore(visitUndoStore.subscribe, visitUndoStore.getSnapshot);
  const mine = useMemo(() => all.filter((e) => e.patientId === patientId), [all, patientId]);
  const net = useNetInfo();
  // Unknown (null) counts as online: the restore call itself says if it can't get through.
  const online = net.isConnected !== false && net.isInternetReachable !== false;

  // Read the clock again whenever an entry changes (e.g. its removal reached the server), not
  // only when one is added or on the 15 s tick: else the first message counts from before the
  // server's removedAt.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (mine.length === 0) return;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, [mine]);

  const items = useMemo(() => {
    const out: VisitUndoItem[] = [];
    for (const entry of mine) {
      const offer = undoOffer(entry, now, online);
      if (offer.kind !== 'gone') out.push({ entry, offer });
    }
    return out;
  }, [mine, now, online]);

  const removedIds = useMemo(() => new Set(mine.map((e) => e.encounterId)), [mine]);

  const undo = useCallback(
    (encounterId: string) =>
      visitUndoStore.restore(encounterId, {
        fetchImpl: (url, init) => fetch(url, init),
        apiBase: getApiUrl(),
        token: TokenStorage.getAuthToken(),
      }),
    [],
  );
  const dismiss = useCallback((encounterId: string) => visitUndoStore.dismiss(encounterId), []);

  return useMemo(() => ({ items, removedIds, undo, dismiss }), [items, removedIds, undo, dismiss]);
}
