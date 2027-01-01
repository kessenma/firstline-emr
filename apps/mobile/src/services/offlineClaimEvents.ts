// apps/mobile/src/services/offlineClaimEvents.ts
// Notices of the shared claim queue (utils/offlineClaims.ts): a claim made offline was lost
// (someone else took it first) or refused, so the person is told. In a file of its own so the
// upload connector and screens can raise or hear them without loading the queue's module.
import type { ClaimNotice } from '../utils/offlineClaims';

type Listener = (notice: ClaimNotice) => void;
const listeners = new Set<Listener>();
const queuedListeners = new Set<() => void>();

export const claimEvents = {
  onNotice(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  notice(notice: ClaimNotice): void {
    listeners.forEach((l) => l(notice));
  },
  /** A claim was queued (start a drain soon). */
  onQueued(listener: () => void): () => void {
    queuedListeners.add(listener);
    return () => {
      queuedListeners.delete(listener);
    };
  },
  queued(): void {
    queuedListeners.forEach((l) => l());
  },
};
