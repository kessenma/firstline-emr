// apps/web/components/adminDashboard/sections/data-exchange/autoSendTiming.ts
// Progress and timer words for the automatic sending card: done / total with a percentage, the
// live countdowns (next send, a patient's quiet time, the next try while OpenEMR can't be
// reached) and how long sending has been stuck. Pure: the card ticks `now` once a second while
// the page is in front and passes it in; times come from the server (`serverTime` gives the
// offset to the browser's clock).

import type { AutoSendStatus, StartRun } from "@/lib/fhir/autosend/api";
import type { JobView } from "@/lib/fhir/jobs/api";
import { STEPPABLE_STATUSES, type FhirJobStatus } from "@/lib/fhir/jobs/types";
import { sendProgress } from "./connectionDisplay";

/** Done / total, cleaned up: never below 0, done never above total. 0 total = 0 %. */
export interface Progress {
  done: number;
  total: number;
  remaining: number;
  /** 0–100, rounded down so it shows 100 only when everything is done. */
  percent: number;
}

function count(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function progressOf(done: number, total: number): Progress {
  const t = count(total);
  const d = Math.min(count(done), t);
  return { done: d, total: t, remaining: t - d, percent: t === 0 ? 0 : d >= t ? 100 : Math.floor((d / t) * 100) };
}

/** "12 of 40 · 30%". */
export function progressText(p: Progress): string {
  return `${p.done} of ${p.total} · ${p.percent}%`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * A countdown: "4:32", "0:45", "1:02:05". Rounded up to the next second so it reads 0:00 only
 * once the time has come; past times read 0:00.
 */
export function countdownText(ms: number): string {
  const s = Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / 1000) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad2(m)}:${pad2(sec)}` : `${m}:${pad2(sec)}`;
}

/**
 * How long something has lasted, ticking: "45 s", "12 min 05 s", "2 h 03 min", "3 days 4 h".
 * Negative (a clock a little ahead) reads 0 s.
 */
export function elapsedText(ms: number): string {
  const s = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${pad2(s % 60)} s`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${pad2(m % 60)} min`;
  const days = Math.floor(h / 24);
  return `${days} days ${h % 24} h`;
}

/** Milliseconds from `now` to an ISO time (negative once passed); null for none or a bad time. */
export function msUntil(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t - now.getTime();
}

/** Milliseconds from an ISO time to `now`; null for none or a bad time. */
export function msSince(iso: string | null | undefined, now: Date): number | null {
  const u = msUntil(iso, now);
  return u === null ? null : -u;
}

/**
 * How far the browser's clock is behind the server's (add it to Date.now()), from the status's
 * `serverTime` and when the answer arrived. 0 without a server time. Under a second is noise.
 */
export function clockOffsetMs(serverTime: string | null | undefined, receivedAtMs: number): number {
  if (!serverTime) return 0;
  const t = Date.parse(serverTime);
  if (Number.isNaN(t)) return 0;
  const off = t - receivedAtMs;
  return Math.abs(off) < 1000 ? 0 : off;
}

/** "Next send in 4:32", or "Sending now" once the time has come. Null without a time. */
export function nextSendText(nextDueAt: string | null | undefined, now: Date): string | null {
  const ms = msUntil(nextDueAt, now);
  if (ms === null) return null;
  return ms > 0 ? `Next send in ${countdownText(ms)}` : "Sending now";
}

/** "next try in 0:45", or "trying again now". Null without a time. */
export function nextTryText(retryAt: string | null | undefined, now: Date): string | null {
  const ms = msUntil(retryAt, now);
  if (ms === null) return null;
  return ms > 0 ? `next try in ${countdownText(ms)}` : "trying again now";
}

/** A waiting patient's quiet time: "sends in 12:47", or "due now". */
export function quietCountdownText(dueAt: string | null | undefined, now: Date): string | null {
  const ms = msUntil(dueAt, now);
  if (ms === null) return null;
  return ms > 0 ? `sends in ${countdownText(ms)}` : "due now";
}

/** "5 sent in the last hour"; null when none or an older server left it out. */
export function sentLastHourText(n: number | undefined): string | null {
  if (!n || n < 0) return null;
  return n === 1 ? "1 sent in the last hour" : `${n} sent in the last hour`;
}

/**
 * The catch-up bar (bounded work: patients whose wait is over). Shown while sending is on or
 * waiting for OpenEMR, for two or more patients; one patient goes in seconds and needs no bar.
 */
export function catchUpProgress(status: Pick<AutoSendStatus, "state" | "catchUp">): Progress | null {
  const c = status.catchUp;
  if (!c || (status.state !== "on" && status.state !== "backing_off")) return null;
  const p = progressOf(c.done, count(c.done) + count(c.due));
  return p.total >= 2 && p.remaining > 0 ? p : null;
}

/** How long a finished "send existing patients" run stays on the card. */
export const START_RUN_SHOWN_MS = 24 * 60 * 60_000;

export interface StartRunView {
  jobId: string;
  progress: Progress;
  running: boolean;
  status: FhirJobStatus;
  startedAt: string;
  finishedAt: string | null;
  /** Why it is retrying or stopped (content-free). */
  error: string | null;
}

/**
 * The "send existing patients" run on the card: the status route's copy, or the fresher one the
 * page steps (`live`, same job). Running runs always; a finished one for a day.
 */
export function startRunView(
  run: StartRun | null | undefined,
  live: { id: string; status: FhirJobStatus; done: number; total: number; finishedAt: string | null; error?: string | null } | null,
  now: Date,
): StartRunView | null {
  if (!run) return null;
  const fresh = live && live.id === run.jobId ? live : null;
  const status = fresh?.status ?? run.status;
  const running = STEPPABLE_STATUSES.includes(status);
  const finishedAt = fresh ? fresh.finishedAt : run.finishedAt;
  if (!running) {
    const ago = msSince(finishedAt, now);
    if (ago === null || ago > START_RUN_SHOWN_MS) return null;
  }
  // A job not stepped yet has no counts in the page's copy; the server's knows its patients.
  const progress = fresh && fresh.total > 0 ? progressOf(fresh.done, fresh.total) : progressOf(run.done, run.total);
  const error = (fresh ? fresh.error : run.error) ?? null;
  return { jobId: run.jobId, progress, running, status, startedAt: run.startedAt, finishedAt, error };
}

/** The run's line: "12 of 40 · 30% · 1 min 23 s so far", "40 of 40 sent · took 3 min 12 s". */
export function startRunText(v: StartRunView, now: Date): string {
  const p = v.progress;
  if (v.running) {
    const so = msSince(v.startedAt, now);
    return `${progressText(p)}${so === null ? "" : ` · ${elapsedText(so)} so far`}`;
  }
  const took = v.finishedAt ? Date.parse(v.finishedAt) - Date.parse(v.startedAt) : Number.NaN;
  const tookText = Number.isNaN(took) ? "" : ` · took ${elapsedText(took)}`;
  if (v.status === "done") return `${p.done} of ${p.total} sent${tookText}`;
  return `Stopped at ${p.done} of ${p.total}${tookText}`;
}

/**
 * The "send existing patients" run while the background sender (telegram-bots container) is
 * running: its progress as the automatic sending card shows it, so the Send panel and Past runs
 * say it goes on in the background instead of "Paused · Open this page" (P6P-PANEL). Null for
 * any other job, a finished run, or while the background sender is silent (then only an open
 * page moves it, and the usual words are true).
 */
export function backgroundStartRun(
  job: Pick<JobView, "id" | "kind" | "status" | "counts"> & Partial<Pick<JobView, "report">>,
  status: Pick<AutoSendStatus, "tickerSilent" | "startRun"> | null | undefined,
): Progress | null {
  const run = status?.startRun;
  if (!status || status.tickerSilent || !run || run.jobId !== job.id || job.kind !== "send") return null;
  if (!STEPPABLE_STATUSES.includes(job.status)) return null;
  // The page's copy of the job is fresher once it has counts; before its first step only the
  // status route knows the total (the same choice as startRunView).
  const p = sendProgress(job);
  return p.total > 0 ? progressOf(p.done, p.total) : progressOf(run.done, run.total);
}
