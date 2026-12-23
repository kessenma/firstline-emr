// apps/mobile/src/utils/listenerRegistry.ts
// Any number of listeners per event (edge audit ST-17).
//
// PowerSyncService kept ONE listener per event: every useSyncStatus / usePowerSyncConnection
// instance registered its own, so the last one mounted won, and unmounting any of them
// removed the listener for all. Each registration here is its own and is removed only by
// the function it returns.

export type ListenerMap = { [event: string]: (...args: any[]) => void };

export class ListenerRegistry<E extends { [K in keyof E]: (...args: any[]) => void }> {
  private listeners = new Map<keyof E, Set<E[keyof E]>>();

  /** Adds a listener; the returned function removes this registration only. */
  add<K extends keyof E>(event: K, listener: E[K]): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    // Wrapped so the same function registered twice counts twice (two hook instances can
    // share a module-level handler) and each removal drops one.
    const entry = ((...args: Parameters<E[K]>) => listener(...args)) as E[K];
    set.add(entry);
    return () => {
      set!.delete(entry);
    };
  }

  /** Calls every listener of the event; one that throws doesn't stop the others. */
  emit<K extends keyof E>(event: K, ...args: Parameters<E[K]>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of [...set]) {
      try {
        listener(...args);
      } catch (error) {
        console.warn(`listener for ${String(event)} failed:`, error);
      }
    }
  }

  count<K extends keyof E>(event: K): number {
    return this.listeners.get(event)?.size ?? 0;
  }

  /** Events with at least one listener (debug info). */
  events(): (keyof E)[] {
    return [...this.listeners.entries()].filter(([, s]) => s.size > 0).map(([e]) => e);
  }

  clear(): void {
    this.listeners.clear();
  }
}
