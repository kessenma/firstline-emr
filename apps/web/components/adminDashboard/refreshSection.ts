// apps/web/components/adminDashboard/refreshSection.ts
//
// The dashboard's refresh button: it reloads what is open instead of spinning for a second.
import type { QueryClient } from "@tanstack/react-query";

/**
 * How a section reloads. `queries`: all of its data is in React Query, so refresh fetches it
 * again and the section stays as it is (tabs, filters, typed text). Without it, refresh mounts
 * the section again, so data it loads on its own (outside React Query) is fetched again too.
 */
export type SectionReload = "queries" | "remount";

/** How long the button may spin while the section's requests are still running. */
export const REFRESH_WAIT_LIMIT_MS = 30_000;

/**
 * Reload what is on screen. The queries of what is mounted (the open section, and on the grid
 * the reminder and checklist cards) are marked stale. With `remount`, nothing is fetched here:
 * the section is mounted again and fetches once, as on first open. Otherwise they are fetched
 * again now. Resolves when those requests are done (or after the wait limit).
 */
export async function refreshOnScreen(
  client: QueryClient,
  options: { remount?: () => void; waitLimitMs?: number } = {},
): Promise<void> {
  if (options.remount) {
    await client.invalidateQueries({ type: "active", refetchType: "none" });
    options.remount();
    await waitUntilIdle(client, options.waitLimitMs ?? REFRESH_WAIT_LIMIT_MS);
    return;
  }
  await client.invalidateQueries({ type: "active" });
}

/** Resolves once no query is fetching (checked after the section had a moment to mount). */
export function waitUntilIdle(client: QueryClient, limitMs: number): Promise<void> {
  const started = Date.now();
  return new Promise((resolve) => {
    const check = () => {
      if (client.isFetching() === 0 || Date.now() - started >= limitMs) resolve();
      else setTimeout(check, 100);
    };
    setTimeout(check, 50);
  });
}
