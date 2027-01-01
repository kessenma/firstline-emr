// apps/web/lib/medgemma/activity.ts
//
// When this process last talked to the model (docs/features/medgemma, Builds and the model):
// requests in flight and when the last one ended. GET /api/medgemma/hold says from it whether
// the model is idle, so a deploy can wait for it to sleep (`--sleep-idle-seconds`) before it
// builds. In memory, shared by every copy of the module in the process (Next bundles
// instrumentation.ts, which runs batches, apart from the route handlers).
import { MEDGEMMA_IDLE_SECONDS } from "@firstline/shared/medgemma";

const shared = ((globalThis as { __firstlineMedgemmaActivity?: { inFlight: number; lastEndedAt: number | null } }).__firstlineMedgemmaActivity ??= {
  inFlight: 0,
  lastEndedAt: null,
});

export function noteRequestStart(): void {
  shared.inFlight += 1;
}

export function noteRequestEnd(now: number = Date.now()): void {
  shared.inFlight = Math.max(0, shared.inFlight - 1);
  shared.lastEndedAt = now;
}

/** Idle: nothing in flight and the last request ended long enough ago for the model to sleep. */
export function modelActivity(now: number = Date.now(), idleSeconds: number = MEDGEMMA_IDLE_SECONDS): { inFlight: number; lastEndedAt: number | null; idle: boolean } {
  const idle = shared.inFlight === 0 && (shared.lastEndedAt === null || now - shared.lastEndedAt > idleSeconds * 1000);
  return { inFlight: shared.inFlight, lastEndedAt: shared.lastEndedAt, idle };
}

/** Test hook. */
export function _resetModelActivity(): void {
  shared.inFlight = 0;
  shared.lastEndedAt = null;
}
