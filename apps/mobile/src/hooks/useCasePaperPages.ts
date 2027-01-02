// apps/mobile/src/hooks/useCasePaperPages.ts
// The paper pages of one case, for PaperPagePanel (round 2, D12): the pages this phone holds
// (its own copy of the chart's photos, so the list is there without a connection), the pages
// waiting in the offline photo queue, and the pages the server refused.
//
// The caller mounts this only while the anesthesia record is on (PaperPagePanel's gate), so
// with the feature off none of its queries exists. The camera, the file system and the upload
// are in services/paperPages.ts, loaded where they are used.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { PAPER_PAGE_SOURCE } from '@firstline/shared/anesthesia';
import { usePowerSync, usePowerSyncQuery, useSyncConnection } from './powersync';
import {
  CASE_PAPER_PAGES_SQL,
  PATIENT_QUEUED_PHOTOS_SQL,
  PAPER_PAGE_NOT_ADDED,
  QUEUED_PHOTOS_OPERATION,
  paperPagesFromRows,
  paperPagesOf,
  queuedPaperPagesOf,
  withJustAdded,
  type PaperPage,
  type PaperPageRow,
  type QueuedPaperPages,
  type QueuedPhotoOfPatient,
} from '../utils/anesthesia/paperPages';

type PaperPagesWork = typeof import('../services/paperPages');
/** Loaded at the point of use: see the note at the top of services/paperPages.ts. */
const work = (): PaperPagesWork => require('../services/paperPages');

export interface ShownAddresses {
  uri: string;
  thumb: string;
}

export interface CasePaperPages {
  /** The case's pages, oldest first. */
  pages: PaperPage[];
  /** Addresses by a page's stored path. A page without one yet shows its line only. */
  addresses: ReadonlyMap<string, ShownAddresses>;
  queued: QueuedPaperPages;
  /** The small pictures of the waiting pages, by queue row. */
  waitingUris: ReadonlyMap<string, string>;
  adding: boolean;
  /** The server's sentence for a page it refused just now, or what else went wrong. */
  error: string | null;
  add: (from: 'camera' | 'library') => Promise<void>;
  discardRefused: () => Promise<void>;
  /** A fresh address for the viewer when a signed one has run out. */
  refresh: (storedPath: string) => Promise<string | null>;
}

export function useCasePaperPages(caseId: string, patientId: string): CasePaperPages {
  const { service } = usePowerSync();
  const { isConnected } = useSyncConnection();
  const pageRows = usePowerSyncQuery<PaperPageRow>(CASE_PAPER_PAGES_SQL, [caseId, PAPER_PAGE_SOURCE], { enabled: !!caseId });
  const queueRows = usePowerSyncQuery<QueuedPhotoOfPatient>(PATIENT_QUEUED_PHOTOS_SQL, [QUEUED_PHOTOS_OPERATION, patientId], {
    enabled: !!patientId,
  });
  // Pages this phone has just uploaded, until the sync brings their rows back.
  const [justAdded, setJustAdded] = useState<PaperPage[]>([]);
  const [addresses, setAddresses] = useState<Map<string, ShownAddresses>>(new Map());
  const [waitingUris, setWaitingUris] = useState<Map<string, string>>(new Map());
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pages = useMemo(
    () => paperPagesOf(withJustAdded(paperPagesFromRows(pageRows.data), justAdded), caseId),
    [pageRows.data, justAdded, caseId],
  );
  const queued = useMemo(() => queuedPaperPagesOf(queueRows.data, caseId), [queueRows.data, caseId]);
  const readQueueAgain = queueRows.refetch;
  const refetchQueue = useCallback(async () => {
    await readQueueAgain?.();
  }, [readQueueAgain]);

  // An address for every page that has none yet: the cached copy, or a signed one when online.
  useEffect(() => {
    const missing = pages.filter((p) => !addresses.has(p.url));
    if (missing.length === 0) return undefined;
    let live = true;
    void Promise.all(
      missing.map(async (page) => [page.url, await work().paperPageAddresses(page, service, isConnected).catch(() => null)] as const),
    ).then((found) => {
      const got = found.filter((f): f is readonly [string, ShownAddresses] => f[1] !== null);
      if (live && got.length > 0) setAddresses((had) => new Map([...had, ...got]));
    });
    return () => {
      live = false;
    };
    // `addresses` is left out on purpose: a page that got no address is asked again when the
    // pages or the connection change, not in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, service, isConnected]);

  // Where the waiting pages' copies are on this phone.
  useEffect(() => {
    if (queued.waiting.length === 0) {
      setWaitingUris((had) => (had.size === 0 ? had : new Map()));
      return;
    }
    const next = new Map<string, string>();
    for (const page of queued.waiting) {
      try {
        next.set(page.id, work().queuedPaperPageUri(page));
      } catch {
        // No picture for this one: its line still says that it waits.
      }
    }
    setWaitingUris(next);
  }, [queued.waiting]);

  const add = useCallback(
    async (from: 'camera' | 'library') => {
      setError(null);
      const photos = await work().pickPaperPagePhotos(from);
      if (photos.length === 0) return;
      setAdding(true);
      try {
        // One after the other, so the pages keep the order they were picked in.
        for (const photo of photos) {
          const done = await work().addPaperPage({ db: service, patientId, caseId, photo, online: isConnected });
          if (done.kind === 'uploaded') {
            setJustAdded((had) => [...had, done.page]);
            setAddresses((had) => new Map(had).set(done.page.url, { uri: done.signedUrl, thumb: done.signedUrl }));
          } else if (done.kind === 'refused') {
            setError(done.message);
            break;
          }
        }
      } catch (e) {
        setError(e instanceof Error && e.message ? e.message : PAPER_PAGE_NOT_ADDED);
      } finally {
        setAdding(false);
        // The queue may have a new row: read it now rather than at its next change.
        void refetchQueue().catch(() => undefined);
      }
    },
    [service, patientId, caseId, isConnected, refetchQueue],
  );

  const discardRefused = useCallback(async () => {
    await work().discardRefusedPaperPages(service, queued.refused);
    await refetchQueue().catch(() => undefined);
  }, [service, queued.refused, refetchQueue]);

  const refresh = useCallback((storedPath: string) => work().freshPaperPageAddress(storedPath), []);

  return { pages, addresses, queued, waitingUris, adding, error, add, discardRefused, refresh };
}
