// packages/shared/src/medgemma/pause.ts
//
// What pauses a MedGemma batch between two patients, and the admin's line about it
// (docs/features/medgemma/README.md, Builds and the model). A batch asks before every patient;
// it pauses for an update's hold (POST /api/medgemma/hold) or, when the model runs on this
// server, for low memory, and tries again a minute later. Pure.

/**
 * Mid-batch floor of available memory (GB), read before every patient when the model runs on
 * this server. On the 8 GB ARM server at least 1.8 GB stayed available during every batch with
 * the model loaded, so the floor sits below that and below the 4 GB start gate (which counts the
 * memory the model then takes); a web image build adds about 3.9 GB, which takes an 8 GB server
 * under it.
 */
export const MEDGEMMA_MIDBATCH_MIN_FREE_GB = 1.5;

/**
 * Memory pressure that pauses a batch: Linux's `some avg10` in /proc/pressure/memory, the share
 * of the last 10 seconds in which at least one program waited for memory (percent). A quiet
 * server sits near 0; a build that pushes programs to swap raises it.
 */
export const MEDGEMMA_MIDBATCH_MAX_PRESSURE = 20;

/** A paused batch tries again this much later (not at the next slot). */
export const MEDGEMMA_PAUSE_RETRY_MS = 60_000;

/** The longest hold an update may ask for: a failed build can't pause suggestions longer. */
export const MEDGEMMA_HOLD_MAX_MINUTES = 30;

/**
 * The model counts as asleep this long after the last request ended: the
 * `--sleep-idle-seconds 120` of the documented container.
 */
export const MEDGEMMA_IDLE_SECONDS = 120;

export type MedGemmaPauseReason = 'hold' | 'memory' | 'pressure';
export const MEDGEMMA_PAUSE_REASONS: readonly MedGemmaPauseReason[] = ['hold', 'memory', 'pressure'];

/** The admin's line without the time: the reason, with the free figure for memory. */
export function medgemmaPauseText(p: { reason: MedGemmaPauseReason; freeGb: number | null; pressure: number | null }): string {
  if (p.reason === 'hold') return 'Suggestions paused while the server updates';
  if (p.reason === 'memory') return `Suggestions paused: server memory is low (${p.freeGb ?? '?'} GB free)`;
  const waited = `programs waited for memory ${Math.round(p.pressure ?? 0)}% of the time`;
  return `Suggestions paused: server memory is low (${p.freeGb === null ? '' : `${p.freeGb} GB free, `}${waited})`;
}

/** What the admin section shows while paused (web; the phone when it gains the section). */
export interface MedGemmaPauseView {
  reason: MedGemmaPauseReason;
  /** medgemmaPauseText at the moment it paused. */
  text: string;
  /** When the batch tries again (ISO), or null. */
  retryAt: string | null;
}

/** The line with when it tries again, in the caller's own time format. */
export function medgemmaPauseLine(p: Pick<MedGemmaPauseView, 'text' | 'retryAt'>, time: (iso: string) => string): string {
  return p.retryAt ? `${p.text}. Tries again at ${time(p.retryAt)}.` : `${p.text}.`;
}

export interface MedGemmaHoldRequest {
  minutes: number;
  reason: string;
}

const REASON_RE = /^[A-Za-z0-9 ._:/@#+-]{1,80}$/;

/** Checks the body of a hold request: minutes (capped at 30) and a short reason. */
export function readHoldRequest(body: unknown): { ok: true; value: MedGemmaHoldRequest } | { ok: false; error: string } {
  if (body === null || body === undefined) return { ok: true, value: { minutes: MEDGEMMA_HOLD_MAX_MINUTES, reason: 'update' } };
  if (typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'Send the hold as an object' };
  const b = body as Record<string, unknown>;
  for (const k of Object.keys(b)) if (k !== 'minutes' && k !== 'reason') return { ok: false, error: `Unknown field: ${k}` };
  let minutes = MEDGEMMA_HOLD_MAX_MINUTES;
  if (b.minutes !== undefined) {
    if (typeof b.minutes !== 'number' || !Number.isFinite(b.minutes) || b.minutes <= 0) return { ok: false, error: 'minutes is a number above 0' };
    minutes = Math.min(b.minutes, MEDGEMMA_HOLD_MAX_MINUTES);
  }
  let reason = 'update';
  if (b.reason !== undefined) {
    if (typeof b.reason !== 'string' || !REASON_RE.test(b.reason)) return { ok: false, error: 'reason is up to 80 plain characters' };
    reason = b.reason;
  }
  return { ok: true, value: { minutes, reason } };
}
