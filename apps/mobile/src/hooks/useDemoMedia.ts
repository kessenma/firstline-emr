// apps/mobile/src/hooks/useDemoMedia.ts
//
// The photos and voice notes a demo visitor tried in one chart or one chat
// (services/demoMedia). Always an empty list on a server that isn't a demo.

import { useMemo, useSyncExternalStore } from 'react';
import {
  demoMediaFor,
  demoMediaStore,
  type DemoMediaItem,
  type DemoMediaPlace,
} from '../services/demoMedia';

const NONE: DemoMediaItem[] = [];

function useDemoMediaFor(place: DemoMediaPlace | null): DemoMediaItem[] {
  const all = useSyncExternalStore(demoMediaStore.subscribe, demoMediaStore.getSnapshot);
  const kind = place?.kind;
  const key = place ? (place.kind === 'chart' ? place.patientId : place.telegramChatId) : '';
  return useMemo(() => {
    if (!kind || !key) return NONE;
    return demoMediaFor(
      kind === 'chart' ? { kind, patientId: key } : { kind, telegramChatId: key },
      all,
    );
  }, [all, kind, key]);
}

/** Demo items attached to a patient's chart media. */
export function useDemoChartMedia(patientId: string | null | undefined): DemoMediaItem[] {
  return useDemoMediaFor(patientId ? { kind: 'chart', patientId } : null);
}

/** Demo items attached to a patient chat. */
export function useDemoChatMedia(telegramChatId: string | null | undefined): DemoMediaItem[] {
  return useDemoMediaFor(telegramChatId ? { kind: 'chat', telegramChatId } : null);
}
