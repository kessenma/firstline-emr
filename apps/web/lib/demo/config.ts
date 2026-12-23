// Docs: https://docs.firstline.care/developers/demo-mode/
// apps/web/lib/demo/config.ts
//
// Is this server a demo? The only place that reads the DEMO_MODE switch and
// the demo_state marker (docs/features/demo-mode-contract.md, section 8).
// Every demo check in the app goes through isDemo(): no hostname checks, no
// NODE_ENV checks.
//
// A server is a demo only with both keys: DEMO_MODE=true and the demo_state
// row. Without the switch isDemo() answers false at once and never touches the
// database, which is the case on every organization's server.

import { createDemoCheck, type DemoCheck } from "./demoCheck";

/** The switch on its own. Says nothing about the marker: prefer isDemo(). */
export function demoEnvOn(): boolean {
  return process.env.DEMO_MODE === "true";
}

/**
 * Password of the private reviewer account, or null when none is wanted.
 * Read by the reset only, which hands it to the seed (lib/demo/seed.ts); it
 * does nothing on a server that isn't a demo.
 */
export function demoReviewerPassword(): string | null {
  const value = process.env.DEMO_REVIEWER_PASSWORD ?? "";
  return value.trim() === "" ? null : value;
}

type MarkerLookup = () => Promise<boolean>;

/** Does demo_state have its row? Throws when the database can't say. */
async function markerRowExists(): Promise<boolean> {
  // Imported here, not at the top: the senders import this file, and most of
  // them never need a database connection for it.
  const { getPool } = await import("@/db/connection");
  const result = await getPool().query("select 1 from demo_state where id = 1 limit 1");
  return (result.rowCount ?? 0) > 0;
}

interface DemoState {
  /** Tests only; null means the real lookup. */
  fakeLookup: MarkerLookup | null;
  check: DemoCheck;
}

// One answer, one cache and one "marker missing" warning for the whole
// process, kept on globalThis like the storage service's singleton: a bundler
// may load this module more than once (per route, or again after a hot
// reload), and the reset's clearDemoCache() has to reach every copy.
const globalForDemo = globalThis as unknown as { __firstlineDemo?: DemoState };

function newState(
  fakeLookup: MarkerLookup | null,
  warn?: (message: string) => void,
): DemoState {
  const state: DemoState = {
    fakeLookup,
    check: createDemoCheck({
      envOn: demoEnvOn,
      markerExists: () => (state.fakeLookup ?? markerRowExists)(),
      warn,
    }),
  };
  return state;
}

function demoState(): DemoState {
  if (!globalForDemo.__firstlineDemo) {
    globalForDemo.__firstlineDemo = newState(null);
  }
  return globalForDemo.__firstlineDemo;
}

/**
 * True when this server is a demo. Cached for about a minute; never throws.
 * When the database can't be read, the last answer it gave stands (false if
 * it never gave one).
 */
export function isDemo(): Promise<boolean> {
  return demoState().check.isDemo();
}

/** Forget the cached answer. The reset calls this after it rewrites the data. */
export function clearDemoCache(): void {
  demoState().check.clear();
}

/**
 * Tests only: answer the marker question without a database. Pass null to go
 * back to the real lookup. Starts from a clean slate either way (no cached
 * answer, the "marker missing" warning not yet given).
 */
export function setDemoMarkerLookupForTests(
  fake: MarkerLookup | null,
  warn?: (message: string) => void,
): void {
  globalForDemo.__firstlineDemo = newState(fake, warn);
}
