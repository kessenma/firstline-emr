// apps/web/lib/portal/session/startLimit.ts
//
// Pairing starts per caller address, in memory (like lib/passwordChangeLimit.ts):
// PORTAL_TIMINGS.pairingStartsPerIp in pairingStartWindowMin minutes. A fixed window per
// address; the map is pruned so a scan from many addresses can't grow it without bound. One
// process only: with several web processes each keeps its own count.

import { PORTAL_TIMINGS } from "@firstline/shared/patient-portal";

const WINDOW_MS = PORTAL_TIMINGS.pairingStartWindowMin * 60 * 1000;
const MAX_KEYS = 10_000;

const starts = new Map<string, { count: number; since: number }>();

function prune(now: number): void {
  for (const [key, w] of starts) if (now - w.since >= WINDOW_MS) starts.delete(key);
  // Still too many live windows: drop the oldest (Map keeps insertion order).
  while (starts.size > MAX_KEYS) {
    const oldest = starts.keys().next().value;
    if (oldest === undefined) break;
    starts.delete(oldest);
  }
}

/** Counts a pairing start for this address; false when the address is over its limit. */
export function allowPairingStart(address: string, now: number = Date.now()): boolean {
  const w = starts.get(address);
  if (!w || now - w.since >= WINDOW_MS) {
    if (starts.size >= MAX_KEYS) prune(now);
    starts.delete(address);
    starts.set(address, { count: 1, since: now });
    return true;
  }
  if (w.count >= PORTAL_TIMINGS.pairingStartsPerIp) return false;
  w.count += 1;
  return true;
}

/** For tests. */
export function resetPairingStartLimit(): void {
  starts.clear();
}

export function pairingStartLimitSize(): number {
  return starts.size;
}
