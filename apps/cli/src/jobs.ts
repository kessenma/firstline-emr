// apps/cli/src/jobs.ts
// The job step loop (OpenEMR plan, Phase 8 → CD7, CD8, CD16). A job moves only when something
// calls /step (CF3), so the CLI steps its own jobs: step, honour Retry-After (another caller
// holds the step lock), repeat until done, failed, or waiting for a decision. At a decision:
// no possible duplicates → apply (asking first on a terminal unless --yes); possible duplicates
// → ask one by one on a terminal, add them all as new with --duplicates new, else hand the job
// to the admins (one notice) and exit 10. Nothing merges without a person choosing. Ctrl-C
// aborts the run (exit 130) and leaves the job as it was; nothing is cancelled.

import { ExitCode, type ExitCodeValue, type HandOverResponse } from "@firstline/shared/cli";
import { retryAfterMs, type HttpClient } from "./http";
import { CliError, isAbort, type CommandContext } from "./output";

// The parts of the web's JobView (apps/web/lib/fhir/jobs/api.ts) the CLI reads. The CLI can't
// import from apps/web; `--json` passes the server's object through unchanged (CD10).

export interface ReasonLike {
  code: string;
  message: string;
  count: number;
}

export interface TypeReportLike {
  new: number;
  matched: number;
  possibleDuplicate: number;
  changedHereKept: number;
  skipped: ReasonLike[];
  failed: ReasonLike[];
}

export interface PossibleDuplicateLike {
  incomingKey: string;
  existingPatientId: string;
  decision?: "merge" | "new";
  incomingLabel?: string;
  existingLabel?: string;
}

export interface JobReportLike {
  byType: Record<string, TypeReportLike>;
  possibleDuplicates?: PossibleDuplicateLike[];
  notes?: string[];
  files?: Array<{ resourceType: string; key: string; lines: number }>;
  send?: Array<{ patientId: string; ready: boolean; reasons: string[]; externalId: string | null; items: Array<{ kind: string; outcome: string; reason?: string }> }>;
  [more: string]: unknown;
}

export interface JobLike {
  id: string;
  kind: string;
  status: string;
  counts: Record<string, number>;
  report: JobReportLike | null;
  fileName: string | null;
  fileSize: number | null;
  error: string | null;
  steps: number;
  createdById: string | null;
  createdByName: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  needsStep: boolean;
  missionId?: string | null;
  apiExport?: { clientName: string | null; level: string };
  [more: string]: unknown;
}

export const JOBS_PATH = "/api/admin/data-exchange/jobs";
const STEPPABLE = new Set(["queued", "running", "applying"]);
/** Wait between steps when a job can't be stepped now and the server gave no Retry-After. */
const IDLE_WAIT_MS = 2000;
/** The longest Retry-After honoured between steps. */
const MAX_STEP_WAIT_MS = 60_000;

export function jobPath(id: string, action = ""): string {
  return `${JOBS_PATH}/${encodeURIComponent(id)}${action ? `/${action}` : ""}`;
}

// ── Reading a job ──

/** Some records refused, not ready or failed (exit 7). */
export function hasProblems(job: JobLike): boolean {
  if ((job.counts?.failed ?? 0) > 0) return true;
  const r = job.report;
  if (!r) return false;
  if (Object.values(r.byType ?? {}).some((t) => (t.failed ?? []).some((f) => f.count > 0))) return true;
  return (r.send ?? []).some((p) => !p.ready || p.items.some((i) => i.outcome === "refused" || i.outcome === "failed"));
}

export function exitCodeForJob(job: JobLike): ExitCodeValue {
  switch (job.status) {
    case "done":
      return hasProblems(job) ? ExitCode.DoneWithProblems : ExitCode.Ok;
    case "undone":
      return ExitCode.Ok;
    case "awaiting_confirmation":
      return ExitCode.NeedsDecision;
    default:
      // failed, cancelled, or a state the CLI doesn't know.
      return ExitCode.Failed;
  }
}

function countsText(counts: Record<string, number>): string {
  return Object.entries(counts ?? {})
    .map(([k, v]) => `${k} ${v}`)
    .join(" · ");
}

function typeLine(name: string, t: TypeReportLike): string {
  const parts: string[] = [];
  if (t.new) parts.push(`${t.new} new`);
  if (t.matched) parts.push(`${t.matched} matched`);
  if (t.possibleDuplicate) parts.push(`${t.possibleDuplicate} possible duplicate${t.possibleDuplicate === 1 ? "" : "s"}`);
  if (t.changedHereKept) parts.push(`${t.changedHereKept} changed here, kept`);
  const skipped = (t.skipped ?? []).reduce((n, s) => n + s.count, 0);
  const failed = (t.failed ?? []).reduce((n, s) => n + s.count, 0);
  if (skipped) parts.push(`${skipped} skipped`);
  if (failed) parts.push(`${failed} failed`);
  return `  ${name.padEnd(20)}${parts.join(" · ") || "nothing"}`;
}

/** The report as lines (the preview, or the result), content-free like the web's. */
export function reportLines(job: JobLike): string[] {
  const r = job.report;
  if (!r) return [];
  const lines = Object.entries(r.byType ?? {}).map(([name, t]) => typeLine(name, t));
  for (const [name, t] of Object.entries(r.byType ?? {})) {
    for (const f of t.failed ?? []) lines.push(`  ${name}: ${f.count} failed: ${f.message}`);
  }
  for (const n of r.notes ?? []) lines.push(`  Note: ${n}`);
  for (const f of r.files ?? []) lines.push(`  File ${f.resourceType}: ${f.lines} lines`);
  for (const p of r.send ?? []) {
    if (!p.ready) lines.push(`  Patient ${p.patientId}: not sent (${p.reasons.join("; ")})`);
    for (const i of p.items) {
      if (i.outcome === "refused" || i.outcome === "failed") lines.push(`  Patient ${p.patientId}: ${i.kind} ${i.outcome}${i.reason ? ` (${i.reason})` : ""}`);
    }
  }
  return lines;
}

const at = (iso: string | null) => (iso ? `${iso.slice(0, 16).replace("T", " ")} UTC` : "—");

export function jobLines(job: JobLike): string[] {
  const lines = [
    `Job ${job.id}`,
    `  Kind      ${job.kind}${job.fileName ? ` (${job.fileName})` : ""}`,
    `  Status    ${job.status}`,
    `  Started   ${at(job.startedAt ?? job.createdAt)}${job.createdByName ? ` by ${job.createdByName}` : ""}`,
  ];
  if (job.finishedAt) lines.push(`  Finished  ${at(job.finishedAt)}`);
  const counts = countsText(job.counts);
  if (counts) lines.push(`  Counts    ${counts}`);
  if (job.error) lines.push(`  Problem   ${job.error}`);
  const report = reportLines(job);
  if (report.length) lines.push("  Report:", ...report.map((l) => `  ${l}`));
  return lines;
}

export function jobRow(job: JobLike): string {
  return [job.id, job.kind.padEnd(11), job.status.padEnd(21), at(job.createdAt), job.createdByName ?? ""].join("  ").trimEnd();
}

// ── Stepping ──

function progressLine(job: JobLike): string {
  const counts = countsText(job.counts);
  return counts ? `${job.status} · ${counts}` : job.status;
}

/** Steps until the job leaves queued/running/applying. Retry-After and idle waits are slept. */
export async function stepUntilSettled(ctx: CommandContext, api: HttpClient, start: JobLike): Promise<JobLike> {
  let job = start;
  let last = "";
  while (STEPPABLE.has(job.status)) {
    const res = await api.request<{ job: JobLike }>(jobPath(job.id, "step"), { method: "POST", idempotent: true });
    job = res.body.job;
    const line = progressLine(job);
    if (line !== last) ctx.out.progress(line);
    last = line;
    if (!STEPPABLE.has(job.status)) break;
    const wait = retryAfterMs(res.headers.get("retry-after"), ctx.rt.now());
    if (wait !== null) await ctx.rt.sleep(Math.min(wait, MAX_STEP_WAIT_MS), ctx.rt.signal);
    else if (!job.needsStep) await ctx.rt.sleep(IDLE_WAIT_MS, ctx.rt.signal);
  }
  return job;
}

export interface DecisionOptions {
  /** --duplicates: "ask" (default) or "new". */
  duplicates: "ask" | "new";
  /** --yes: apply without asking when there are no possible duplicates. */
  yes: boolean;
}

type Decision = { incomingKey: string; decision: "merge" | "new" };

async function askDuplicate(ctx: CommandContext, d: PossibleDuplicateLike, n: number, of: number): Promise<"merge" | "new" | null> {
  const incoming = d.incomingLabel ?? `Patient ${d.incomingKey} in the file`;
  const existing = d.existingLabel ?? "an existing chart";
  ctx.out.error(`Possible duplicate ${n} of ${of}: ${incoming} looks like ${existing}.`);
  for (let tries = 0; tries < 3; tries++) {
    const a = await ctx.rt.prompt("Merge into the existing chart, or add as a new patient? [merge/new] ");
    if (a === null) return null;
    const v = a.trim().toLowerCase();
    if (v === "m" || v === "merge") return "merge";
    if (v === "n" || v === "new") return "new";
  }
  return null;
}

async function handOver(ctx: CommandContext, api: HttpClient, job: JobLike, count: number): Promise<ExitCodeValue> {
  let notified: boolean | null = null;
  try {
    notified = (await api.request<HandOverResponse>(jobPath(job.id, "hand-over"), { method: "POST", idempotent: true })).body?.notified ?? null;
  } catch (err) {
    if (isAbort(err)) throw err;
    ctx.out.error(`firstline couldn't tell the admins (${err instanceof CliError ? err.message : "unexpected error"}).`);
  }
  const s = count === 1 ? "" : "s";
  const told = notified === null ? "" : " The admins got a notice.";
  ctx.out.error(`${count} possible duplicate${s} ${count === 1 ? "needs" : "need"} an admin's decision in Data exchange; the job waits there.${told}`);
  ctx.out.error(`To decide here instead, on a terminal: firstline jobs watch ${job.id}`);
  return ExitCode.NeedsDecision;
}

/**
 * A job waiting at awaiting_confirmation: confirm it (returns the job, now applying) or stop
 * with an exit code (10, the job left waiting).
 */
export async function decide(
  ctx: CommandContext,
  api: HttpClient,
  job: JobLike,
  opts: DecisionOptions,
): Promise<{ job: JobLike } | { exitCode: ExitCodeValue; job: JobLike }> {
  ctx.out.progress("Preview:");
  for (const l of reportLines(job)) ctx.out.progress(l);
  const dups = job.report?.possibleDuplicates ?? [];
  let decisions: Decision[] = [];

  if (dups.length) {
    if (opts.duplicates === "new") {
      decisions = dups.map((d) => ({ incomingKey: d.incomingKey, decision: "new" }));
    } else if (ctx.interactive) {
      for (const [i, d] of dups.entries()) {
        const choice = await askDuplicate(ctx, d, i + 1, dups.length);
        if (!choice) return { exitCode: await handOver(ctx, api, job, dups.length), job };
        decisions.push({ incomingKey: d.incomingKey, decision: choice });
      }
    } else {
      return { exitCode: await handOver(ctx, api, job, dups.length), job };
    }
  } else if (ctx.interactive && !opts.yes) {
    const a = (await ctx.rt.prompt("Apply these changes? [y/N] "))?.trim().toLowerCase();
    if (a !== "y" && a !== "yes") {
      ctx.out.error(`Not applied. The job waits in Data exchange. To apply it later: firstline jobs watch ${job.id}`);
      return { exitCode: ExitCode.NeedsDecision, job };
    }
  }

  const res = await api.request<{ job: JobLike }>(jobPath(job.id, "confirm"), { method: "POST", json: { decisions }, idempotent: false });
  return { job: res.body.job };
}

/** Steps a job to its end or the next decision, deciding as `decide` does. */
export async function settleJob(
  ctx: CommandContext,
  api: HttpClient,
  start: JobLike,
  opts: DecisionOptions,
): Promise<{ job: JobLike; exitCode: ExitCodeValue }> {
  let job = start;
  for (;;) {
    job = await stepUntilSettled(ctx, api, job);
    if (job.status !== "awaiting_confirmation") return { job, exitCode: exitCodeForJob(job) };
    const d = await decide(ctx, api, job, opts);
    if ("exitCode" in d) return d;
    job = d.job;
  }
}
