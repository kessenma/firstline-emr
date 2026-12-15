// apps/web/lib/demo/demoCheck.ts
//
// The rule behind isDemo(), with nothing imported: the switch and the marker
// lookup are passed in, so it runs in a unit test without a database.
// lib/demo/config.ts wires it to process.env and Postgres.
//
// Two keys (docs/features/demo-mode-plan.md, D2): the DEMO_MODE switch AND the
// demo_state row. The switch alone changes nothing.

/** How long an answer from the database is reused. */
export const DEMO_CACHE_MS = 60_000;
/** After a failed lookup, how soon the database is asked again. */
export const DEMO_RETRY_MS = 5_000;

export const DEMO_MARKER_MISSING_WARNING =
  "[demo] DEMO_MODE is true but this database has no demo_state row, so nothing " +
  "about the demo is switched on. The row is only written by seeding an empty database.";

export interface DemoCheckDeps {
  /** The DEMO_MODE switch. Read on every call; never cached. */
  envOn: () => boolean;
  /** Does the demo_state row exist? May throw (database down, table missing). */
  markerExists: () => Promise<boolean>;
  now?: () => number;
  warn?: (message: string) => void;
  cacheMs?: number;
  retryMs?: number;
}

export interface DemoCheck {
  /** Never throws. */
  isDemo(): Promise<boolean>;
  /** Forget the cached answer (after a reset, and in tests). */
  clear(): void;
}

export function createDemoCheck(deps: DemoCheckDeps): DemoCheck {
  const now = deps.now ?? Date.now;
  const warn = deps.warn ?? ((message: string) => console.warn(message));
  const cacheMs = deps.cacheMs ?? DEMO_CACHE_MS;
  const retryMs = deps.retryMs ?? DEMO_RETRY_MS;

  let cached: { value: boolean; until: number } | null = null;
  // The last answer the database really gave. Used only when a later lookup
  // fails, so a database hiccup on a demo doesn't switch its guards off.
  // On a real server it is always false.
  let lastKnown = false;
  let warnedMissing = false;
  let inFlight: Promise<boolean> | null = null;

  async function load(): Promise<boolean> {
    try {
      const exists = (await deps.markerExists()) === true;
      lastKnown = exists;
      cached = { value: exists, until: now() + cacheMs };
      if (!exists && !warnedMissing) {
        warnedMissing = true;
        warn(DEMO_MARKER_MISSING_WARNING);
      }
      return exists;
    } catch (error) {
      cached = { value: lastKnown, until: now() + retryMs };
      try {
        warn(
          `[demo] could not read demo_state (${error instanceof Error ? error.message : String(error)}); ` +
            `treating this server as ${lastKnown ? "a demo, as before" : "not a demo"}.`,
        );
      } catch {
        // A broken logger must not make isDemo() throw.
      }
      return lastKnown;
    }
  }

  return {
    async isDemo() {
      try {
        // Switch off: no lookup, no cache, no cost. This is every real server.
        if (!deps.envOn()) return false;
        if (cached && now() < cached.until) return cached.value;
        if (!inFlight) {
          inFlight = load().finally(() => {
            inFlight = null;
          });
        }
        return await inFlight;
      } catch {
        return false;
      }
    },
    clear() {
      cached = null;
    },
  };
}
