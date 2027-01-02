// src/whatsNew/signals.ts
//
// When the launch sheet may be asked for: Home tells when it is in front, the DEBUG row asks
// for the sheet at once (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W4).
// The host (components/whats-new/WhatsNewLaunchHost.tsx) listens. Counters rather than events,
// so a signal sent before the host listens (Home mounts before its parent's effects run) is
// still seen. Pure: no React Native imports.

type Listener = () => void;

let homeShownCount = 0;
let homeInFront = false;
let forcedCount = 0;
const listeners = new Set<Listener>();

function emit(): void {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // A listener's failure is its own.
    }
  });
}

export interface WhatsNewSignals {
  /** Goes up each time Home comes to the front. */
  homeShownCount: number;
  /** Home is in front now. */
  homeInFront: boolean;
  /** Goes up each time the DEBUG row asks for the sheet. */
  forcedCount: number;
}

export const whatsNewSignals = {
  homeShown(): void {
    homeShownCount += 1;
    homeInFront = true;
    emit();
  },
  homeHidden(): void {
    homeInFront = false;
    emit();
  },
  /** The DEBUG row: show the sheet whatever is stored. */
  force(): void {
    forcedCount += 1;
    emit();
  },
  read(): WhatsNewSignals {
    return { homeShownCount, homeInFront, forcedCount };
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** Tests only. */
export function _resetWhatsNewSignals(): void {
  homeShownCount = 0;
  homeInFront = false;
  forcedCount = 0;
  listeners.clear();
}
