// apps/mobile/src/utils/minimizedSheets.ts
// Which bottom sheets are folded down to their pill right now. A minimized sheet (the Data
// Preferences sheet until Continue, a video call) stays on top of every screen just above the tab
// bar, so screens keep their last rows, floating buttons and form footers above it
// (hooks/useBottomChrome.ts). BottomSheet reports here; nothing else writes.

type Listener = () => void;

export interface MinimizedSheetsStore {
  /** `id` is folded down (true) or open / closed (false). */
  set: (id: string, minimized: boolean) => void;
  /** True while at least one sheet is folded down. */
  any: () => boolean;
  subscribe: (listener: Listener) => () => void;
}

export function createMinimizedSheetsStore(): MinimizedSheetsStore {
  const ids = new Set<string>();
  const listeners = new Set<Listener>();
  const notify = () => listeners.forEach((l) => l());
  return {
    set(id, minimized) {
      const had = ids.has(id);
      if (minimized === had) return;
      if (minimized) ids.add(id);
      else ids.delete(id);
      notify();
    },
    any: () => ids.size > 0,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The app's one store. */
export const minimizedSheets = createMinimizedSheetsStore();
